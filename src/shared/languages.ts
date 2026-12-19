export const languages = ['cpp', 'py', 'c', 'rs', 'go', 'cs', 'js', 'ts', 'java'] as const
export type Language = (typeof languages)[number]
export const names = {
  cpp: 'C++',
  py: 'Python',
  c: 'C',
  rs: 'Rust',
  go: 'Go',
  cs: 'C#',
  js: 'JavaScript',
  ts: 'TypeScript',
  java: 'Java',
}
export const syntax = {
  cpp: 'cpp',
  py: 'python',
  c: 'c',
  rs: 'rust',
  go: 'go',
  cs: 'csharp',
  js: 'javascript',
  ts: 'typescript',
  java: 'java',
}
export const servers = {
  cpp: 'clangd',
  py: 'Pyright',
  c: 'clangd',
  rs: 'rust-analyzer',
  go: 'gopls',
  cs: 'csharp-ls',
  js: 'typescript-language-server',
  ts: 'typescript-language-server',
  java: 'Eclipse JDT LS',
}
export const multiplier = (language: string) => (['py', 'js', 'ts', 'cs', 'java'].includes(language) ? 3 : 1)
