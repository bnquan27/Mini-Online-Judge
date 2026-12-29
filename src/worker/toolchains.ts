import type { Language } from '../shared/languages'

type Toolchain = { file: string; build?: string; run: string }
export const toolchains: Record<Language, Toolchain> = {
  cpp: {
    file: 'main.cpp',
    build: 'g++ -O2 -std=c++17 main.cpp -o main',
    run: './main',
  },
  py: { file: 'main.py', run: 'python3 -I -B main.py' },
  c: {
    file: 'main.c',
    build: 'gcc -O2 -std=c17 main.c -lm -o main',
    run: './main',
  },
  rs: {
    file: 'main.rs',
    build: 'rustc --edition=2021 -O main.rs',
    run: './main',
  },
  go: {
    file: 'main.go',
    // Keep the prebuilt packages read-only; Go writes trim.txt at the cache root.
    build: `sh -c 'mkdir /tmp/go-cache && ln -s /opt/go-cache/?? /tmp/go-cache/ && date +%s > /tmp/go-cache/trim.txt || exit 125; GOCACHE=/tmp/go-cache go build -o main main.go'`,
    // The Go compiler needs more descriptors than the submitted program.
    run: `sh -c 'ulimit -n 64 && exec ./main'`,
  },
  cs: {
    file: 'Main.cs',
    build: 'dotnet /usr/share/dotnet/sdk/*/Roslyn/bincore/csc.dll @/opt/build.rsp Main.cs',
    run: 'dotnet exec --runtimeconfig /opt/Main.runtimeconfig.json Main.dll',
  },
  js: { file: 'main.js', build: 'node --check main.js', run: 'node main.js' },
  ts: {
    file: 'main.ts',
    build:
      'tsc --target ES2022 --module commonjs --skipLibCheck --typeRoots /usr/local/lib/node_modules/@types main.ts',
    run: 'node main.js',
  },
  java: {
    file: 'Main.java',
    build: 'javac -J-XX:ActiveProcessorCount=1 -J-Xmx96m -proc:none Main.java',
    run: 'java -XX:ActiveProcessorCount=1 -XX:MaxRAMPercentage=70 Main',
  },
}
