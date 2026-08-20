declare module 'mammoth' {
  export interface ConvertResult {
    value: string;
    messages: Array<{ type: string; message: string }>;
  }

  export interface InputOptions {
    /** Node.js Buffer containing a .docx file. */
    buffer?: Buffer;
    /** ArrayBuffer containing a .docx file (browser path). */
    arrayBuffer?: ArrayBuffer;
    /** Filesystem path to a .docx file. */
    path?: string;
  }

  export function extractRawText(input: InputOptions): Promise<ConvertResult>;
  export function convertToHtml(input: InputOptions): Promise<ConvertResult>;
  export function convertToMarkdown(input: InputOptions): Promise<ConvertResult>;
}
