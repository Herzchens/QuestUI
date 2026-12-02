"""Offline converter for pinned, resolved Fold Spec geometry.

No network or solver in the Discord renderer. Sample original analytic
operations, preserve source sampled paths, quantize and validate the complete
piecewise-linear edge-length bounds before exporting.
"""
import argparse
import base64
import hashlib
import json
import math
from pathlib import Path

Q = 1000  # 0.001 mm
MAX_ERROR = .005
MAX_VERTICES = 4096
MAX_KEYS = 4096

def sub(a, b):
    return [x-y for x,y in zip(a,b)]

def dot(a,b):
    return sum(x*y for x,y in zip(a,b))

def norm(v):
    return math.sqrt(dot(v,v))

def cross(a,b):
    return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]

def rotate(p,a,b,angle):
    axis=sub(b,a)
    size=norm(axis)
    assert size>1e-9
    k=[x/size for x in axis]
    v=sub(p,a)
    c,s=math.cos(angle),math.sin(angle)
    n=cross(k,v)
    return [a[i]+v[i]*c+n[i]*s+k[i]*dot(k,v)*(1-c) for i in range(3)]

def analytic(op, mesh, t):
    u=t*t*(3-2*t) if op['easing']=='smoothstep' else t
    a,b=op['axisMm']
    angle=math.radians(op['angleDeg'])*u
    if op['kind']=='rigid':
        move=[x*u for x in op['translationMm']]
        move[2]+=op['liftMm']*math.sin(math.pi*u)
        return [[x+y for x,y in zip(rotate(v,a,b,angle),move)] for v in op['startPositionsMm']]
    moving=set(op['movingFaces'])
    ids={i for f in mesh['faces'] if f['id'] in moving for i in f['vertices']}
    return [rotate(v,a,b,angle) if i in ids else v for i,v in enumerate(op['startPositionsMm'])]

def quantize(frame):
    return [[round(v*Q) for v in p] for p in frame]

def encode(frames):
    prior=[0]*(3*len(frames[0]))
    result=bytearray()
    for frame in frames:
        flat=[v for p in frame for v in p]
        for i,n in enumerate(flat):
            d=n-prior[i]
            prior[i]=n
            z=2*d if d>=0 else -2*d-1
            while z>=128:
                result.append((z&127)|128)
                z>>=7
            result.append(z)
    return base64.b64encode(result).decode('ascii')

def edges(mesh):
    uv=[v['uvMm'] for v in mesh['vertices']]
    pairs={tuple(sorted((f['vertices'][i],f['vertices'][(i+1)%3]))) for f in mesh['faces'] for i in range(3)}
    result=[(i,j,norm(sub(uv[i],uv[j]))*Q) for i,j in sorted(pairs)]
    assert all(l>0 for _,_,l in result)
    return result

def interval_error(a,b,rest):
    largest=0.
    for i,j,l in rest:
        p=sub(a[i],a[j])
        d=sub(sub(b[i],b[j]),p)
        dd=dot(d,d)
        t=min(1.,max(0.,-dot(p,d)/dd)) if dd else 0.
        shortest=norm([x+t*y for x,y in zip(p,d)])
        longest=max(norm(p),norm(sub(b[i],b[j])))
        largest=max(largest,abs(shortest/l-1),abs(longest/l-1))
    return largest

def pack(doc, source_hash):
    g=doc['geometry']
    meshes=g['meshes']
    ids={m['id']:i for i,m in enumerate(meshes)}
    assert len(ids)==len(meshes)
    assert len(doc['sheets'])==1
    output={'version':1,'sha256':source_hash,'quantization':Q,'meshes':[],'ops':[]}
    for m in meshes:
        assert 0<len(m['vertices'])<=MAX_VERTICES
        faces=[f['vertices'] for f in m['faces']]
        assert faces and all(len(f)==3 and all(0<=i<len(m['vertices']) for i in f) for f in faces)
        output['meshes'].append({'vertices':len(m['vertices']),'faces':faces})
    maximum=0.
    samples=0
    for op in g['operations']:
        mesh=meshes[ids[op['mesh']]]
        if op['kind']=='sampled':
            keys=op['keys']
            times=[k['at'] for k in keys]
            frames=[quantize(k['positionsMm']) for k in keys]
        elif op['kind'] in ('rigid','hinge'):
            times=[i/64 for i in range(65)]
            frames=[quantize(analytic(op,mesh,t)) for t in times]
        else:
            raise ValueError('Unsupported operation '+op['kind'])
        assert 2<=len(times)<=MAX_KEYS and times[0]==0 and times[-1]==1
        assert all(a<b for a,b in zip(times,times[1:]))
        assert all(len(f)==len(mesh['vertices']) and all(len(p)==3 for p in f) for f in frames)
        rest=edges(mesh)
        error=max(interval_error(a,b,rest) for a,b in zip(frames,frames[1:]))
        if error>MAX_ERROR:
            raise ValueError(f"{op['id']}: packed continuous edge error {error:.7f} > {MAX_ERROR}")
        maximum=max(maximum,error)
        samples+=len(frames)
        item={'mesh':ids[op['mesh']],'ms':op['durationMs'],'times':times,'xyz':encode(frames)}
        assert item['ms']>0
        if op['kind']=='sampled' and any('layerHint' in k for k in keys):
            item['layers']=[k.get('layerHint',{}).get('ranks') for k in keys]
        output['ops'].append(item)
    output['maxRelativeEdgeError']=maximum
    print(f"Fold Spec pack: {len(output['ops'])} operations, {samples} frames, maximum continuous relative edge error {maximum:.8f}")
    return output

def main():
    p=argparse.ArgumentParser()
    p.add_argument('input',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--log-chunks',action='store_true')
    p.add_argument('--expected-sha256')
    p.add_argument('--check',action='store_true')
    args=p.parse_args()
    raw=args.input.read_bytes()
    source_hash=hashlib.sha256(raw).hexdigest()
    if args.expected_sha256 and source_hash!=args.expected_sha256:
        raise ValueError('Source SHA-256 does not match the pinned crane document')
    model=pack(json.loads(raw),source_hash)
    data=json.dumps(model,separators=(',',':'),allow_nan=False)
    result=data
    if args.output.suffix=='.ts':
        result=(
            '// Generated by scripts/origami-bake/packFoldSpec.py from the pinned MIT FoldLab crane.\n'
            + '// Source SHA256: '+source_hash+'\n'
            + '// Do not hand-edit. See THIRD_PARTY_NOTICES.md.\n'
            + 'export const CRANE_PACKED_JSON='+json.dumps(data,ensure_ascii=True)+';\n'
        )
    if args.check:
        if args.output.read_bytes()!=result.encode('ascii'):
            raise ValueError('Committed origami playback differs from the deterministic bake')
    else:
        args.output.write_bytes(result.encode('ascii'))
    print(f"Packed model: {len(data)} bytes")
    if args.log_chunks:
        for i in range(0,len(data),4000):
            print(f"ORIGAMI_BAKE_CHUNK {i//4000:05d} {data[i:i+4000]}")
        print(f"ORIGAMI_BAKE_END {len(data)} {hashlib.sha256(data.encode('ascii')).hexdigest()}")

if __name__=='__main__':
    main()
