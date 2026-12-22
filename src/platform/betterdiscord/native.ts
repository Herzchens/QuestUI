const api = () => (globalThis as any).BdApi;
export function nativeComponent(...keys: string[]) {
    const webpack = api()?.Webpack;

    return webpack?.getModule?.((value: any) => {
        for (let depth = 0; value && depth < 8; depth++) {
            if (typeof value === "function") return keys.every(key => String(value).includes(key));
            if (!value.$$typeof) return false;
            value = value.type ?? value.render;
        }
        return false;
    }, { searchExports: true }) ?? webpack?.getByStrings?.(...keys, { searchExports: true });
}
export function findByCodeLazy(...keys: string[]) {
    let component: any;
    let retryAt = 0;
    return (props: object) => {
        if (!component && Date.now() >= retryAt) {
            retryAt = Date.now() + 5000;
            component = nativeComponent(...keys);
        }
        return component ? api().React.createElement(component, props) : null;
    };
}
export const findComponentByCodeLazy = findByCodeLazy;
export function findByPropsLazy(...keys: string[]) {
    return { getBadges: () => api()?.Webpack.getByKeys?.(...keys)?.getBadges?.() ?? [] };
}
