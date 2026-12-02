import { access, readdir, readFile, stat, statfs } from "fs/promises";
import { constants } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import type { PreflightCheck } from "./preflight";
import { compareSemver } from "./logic";
import { assertSafeGitExecutionEnvironment } from "./checkoutSafety";

type Add=(id:string,label:string,status:PreflightCheck["status"],detail:string)=>void;
type Run=(command:string,args:string[],cwd:string)=>Promise<{stdout:string}>;
/** Read-only checks for the actual build host; access/space are advisory, not
 * proof that a subsequent snapshot or build will succeed. */
export async function inspectBuildHost(root:string,buildCommand:string|undefined,run:Run,add:Add,start:(id:string)=>void):Promise<boolean>{
    const supported=["win32","darwin","linux"].includes(process.platform);
    add("platform","Desktop platform",supported?"pass":"fail",process.platform+" · "+process.arch);
    try{assertSafeGitExecutionEnvironment();add("git-context","Git execution context","pass","No inherited repository/index overrides");}
    catch(error){add("git-context","Git execution context","fail",error instanceof Error?error.message:"Unsupported Git context");return false;}
    const probe=async(id:string,label:string,task:()=>Promise<string>)=>{
        start(id);
        try{add(id,label,"pass",await task());return true;}
        catch{add(id,label,"fail",label+" unavailable");return false;}
    };
    const results=await Promise.all([
        probe("git","Git toolchain",async()=> (await run("git",["--version"],root)).stdout.trim()),
        (async()=>{
            start("node");
            try{
                const version=(await (buildCommand?.startsWith("flatpak-spawn ")
                    ?run("flatpak-spawn",["--host","node","--version"],root):run("node",["--version"],root))).stdout.trim();
                const manifest=JSON.parse(await readFile(join(root,"package.json"),"utf8"));
                const range=manifest.engines?.node;
                const minimum=typeof range==="string"?/^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(range):null;
                if(minimum){
                    const required="v"+minimum[1]+"."+(minimum[2]??"0")+"."+(minimum[3]??"0");
                    const comparison=compareSemver(version,required);
                    const ok=comparison!==null&&comparison>=0;
                    add("node","Build Node.js",ok?"pass":"fail",version+" · requires "+range);return ok;
                }
                add("node","Build Node.js",range?"warning":"pass",version+(range?" · unsupported engine range; build remains authoritative":" · executable available"));
                return true;
            }catch{add("node","Build Node.js","fail","Host Node.js or package manifest unavailable");return false;}
        })(),
        probe("environment","Vencord build source",async()=>{
            for(const name of ["package.json","scripts/build/build.mjs"])if(!(await stat(join(root,name))).isFile())throw Error("Missing build source");
            return "Manifest and build entry point present";
        }),
        probe("writable","Source write access",async()=>{await access(root,constants.W_OK);return "Vencord root writable (advisory)";})
    ]);
    return supported&&results.every(Boolean);
}
export async function inspectRecoveryStorage(dist:string,add:Add):Promise<boolean>{
    try{
        let bytes=0,entries=0;
        async function size(dir:string){
            for(const entry of await readdir(dir,{withFileTypes:true})){
                if(++entries>20000)throw Error("Snapshot estimate exceeded scan budget");
                const path=join(dir,entry.name);
                if(entry.isDirectory())await size(path);
                else if(entry.isFile())bytes+=(await stat(path)).size;
                else throw Error("Unsupported entry");
            }
        }
        await size(dist);await access(tmpdir(),constants.W_OK);
        const fs=await statfs(tmpdir());const free=fs.bavail*fs.bsize;
        const ok=free>=bytes+1024*1024;
        add("storage","Recovery storage",ok?"pass":"fail",Math.ceil(bytes/1048576)+" MiB snapshot estimate; "+Math.floor(free/1048576)+" MiB available");
        return ok;
    }catch{
        add("storage","Recovery storage","warning","Could not estimate snapshot storage; actual snapshot must succeed before mutation");
        return true;
    }
}

export async function inspectRecoveryReadiness(root:string,verify:(dir:string)=>Promise<void>,add:Add,start:(id:string)=>void):Promise<boolean>{
    const dist=join(root,"dist");
    start("runtime");
    try{await verify(dist);add("runtime","Existing Vencord runtime","pass","Required files and tree verified");}
    catch{add("runtime","Existing Vencord runtime","fail","Required runtime files are missing or unsafe");return false;}
    start("storage");
    return inspectRecoveryStorage(dist,add);
}
