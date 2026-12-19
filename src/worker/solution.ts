import { argumentsFor, type Signature } from '../shared/solution'

export function testInput(s: Signature, input: string, cpp: boolean) {
  const args = argumentsFor(s, input)
  if (!args) throw Error('Invalid Solution input')
  return cpp
    ? args.flatMap((v) => (typeof v === 'number' ? [v] : [v.length, ...v])).join(' ')
    : JSON.stringify(args)
}

export function program(s: Signature, source: string, cpp: boolean) {
  if (!cpp)
    return `${source}

import contextlib, json, sys
with contextlib.redirect_stdout(sys.stderr):
    result = Solution().${s.method}(*json.load(sys.stdin))
print(json.dumps(result, separators=(',', ':')))
`
  const args = s.params.map((_, i) => 'arg' + i)
  const read = s.params
    .map((p, i) =>
      p.type === 'int'
        ? `int arg${i}; cin >> arg${i};`
        : `int n${i}; cin >> n${i}; vector<int> arg${i}(n${i}); for(auto &x : arg${i}) cin >> x;`,
    )
    .join('\n')
  return `#include <bits/stdc++.h>
#include <unistd.h>
using namespace std;
#line 1 "solution.cpp"
${source}

#line 1 "judge.cpp"
int main(){
 ${read}
 int output = dup(STDOUT_FILENO);
 dup2(STDERR_FILENO, STDOUT_FILENO);
 Solution instance;
 auto answer = instance.${s.method}(${args.join(', ')});
 cout.flush();
 fflush(stdout);
 dup2(output, STDOUT_FILENO);
 close(output);
 static_assert(is_same_v<decltype(answer), ${s.returns === 'int' ? 'int' : 'vector<int>'}>);
 ${
   s.returns === 'int'
     ? 'cout << answer;'
     : `cout << '[';
 for(size_t i=0;i<answer.size();++i) cout << (i ? "," : "") << answer[i];
 cout << ']';`
 }
}
`
}
