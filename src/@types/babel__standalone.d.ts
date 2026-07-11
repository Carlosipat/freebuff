declare module '@babel/standalone' {
  export interface BabelTransformOptions {
    presets?: any[];
    plugins?: any[];
    filename?: string;
    retainLines?: boolean;
    compact?: boolean;
    sourceMaps?: boolean | 'inline' | 'both';
  }

  export interface BabelTransformResult {
    code: string | null;
    map?: object | null;
    ast?: object | null;
  }

  export function transform(code: string, options?: BabelTransformOptions): BabelTransformResult;
  export function transformFile(filename: string, options?: BabelTransformOptions): Promise<BabelTransformResult>;
  export function transformFromAst(ast: object, code?: string, options?: BabelTransformOptions): BabelTransformResult;

  export const availablePresets: Record<string, object>;
  export const availablePlugins: Record<string, object>;
  export const version: string;

  const Babel: {
    transform: typeof transform;
    transformFile: typeof transformFile;
    transformFromAst: typeof transformFromAst;
    availablePresets: typeof availablePresets;
    availablePlugins: typeof availablePlugins;
    version: typeof version;
  };

  export default Babel;
}
