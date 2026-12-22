import type { ComponentType } from "react";
let Boundary: any;
function ErrorBoundary(props: any) {
    const R = (globalThis as any).BdApi.React;
    Boundary ??= class extends R.Component {
        state = { failed: false };
        static getDerivedStateFromError() { return { failed: true }; }
        render() {
            return !this.state.failed ? this.props.children : this.props.fallback
                ? R.createElement(this.props.fallback, { wrappedProps: this.props.wrappedProps }) : null;
        }
    };
    return R.createElement(Boundary, props);
}
export default Object.assign(ErrorBoundary, {
    wrap(Component: ComponentType<any>, options: { fallback(props: any): any; }) {
        let Guard: any;
        return (props: any) => {
            const R = (globalThis as any).BdApi.React;
            Guard ??= class extends R.Component {
                state = { failed: false };
                static getDerivedStateFromError() { return { failed: true }; }
                render() {
                    return this.state.failed ? options.fallback({ wrappedProps: this.props }) : R.createElement(Component, this.props);
                }
            };
            return R.createElement(Guard, props);
        };
    }
});
