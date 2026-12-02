/** Map the absolute canvas to its actual containing padding box, not the
 * shell's border box. Account for popout translation and CSS scale. */
export function canvasSurfaceRect(root: HTMLElement): DOMRect {
    const outer = root.getBoundingClientRect();
    const sx = root.offsetWidth > 0 ? outer.width / root.offsetWidth : 1;
    const sy = root.offsetHeight > 0 ? outer.height / root.offsetHeight : 1;
    return new DOMRect(outer.left + root.clientLeft * sx, outer.top + root.clientTop * sy,
        root.clientWidth * sx, root.clientHeight * sy);
}

/** Clip to actual scrollport; overlay scrollbars remain native. */
export function intersectSurface(a: DOMRectReadOnly, b: DOMRectReadOnly): DOMRect {
    const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top);
    return new DOMRect(left, top, Math.max(0, Math.min(a.right, b.right) - left),
        Math.max(0, Math.min(a.bottom, b.bottom) - top));
}
