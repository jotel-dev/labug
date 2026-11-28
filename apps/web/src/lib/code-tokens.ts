/** Small safe display tokenizer for supplied TypeScript; never executes or injects HTML. */
export function codeTokens(line: string): { text: string; tone: string }[] {
  return line
    .split(
      /(\/\/[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:const|let|export|import|from|return|if|throw|function|async|await|type|interface|true|false|null)\b|\b\d+\b)/g,
    )
    .filter(Boolean)
    .map((text) => ({
      text,
      tone: text.startsWith('//')
        ? 'code-comment'
        : /^['"]/.test(text)
          ? 'code-string'
          : /^\d/.test(text)
            ? 'code-number'
            : /^(const|let|export|import|from|return|if|throw|function|async|await|type|interface|true|false|null)$/.test(
                  text,
                )
              ? 'code-keyword'
              : '',
    }));
}
