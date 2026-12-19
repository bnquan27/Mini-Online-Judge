import Markdown from 'react-markdown'
import math from 'remark-math'
import katex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import type { Problem } from '../shared/model'
import { Badge } from './ui'
export function Statement({ p }: { p: Problem }) {
  return (
    <article>
      <h1>{p.title}</h1>
      <div className="row">
        <Badge value={p.difficulty} />
        <small>{p.tags}</small>
      </div>
      <Markdown skipHtml disallowedElements={['img']} remarkPlugins={[math]} rehypePlugins={[katex]}>
        {p.statement}
      </Markdown>
      {p.solution && (
        <p>
          Viết{' '}
          <code>
            Solution.{p.solution.method}({p.solution.params.map((p) => p.name).join(', ')})
          </code>{' '}
          và trả về <code>{p.solution.returns}</code>. Hệ thống tự đọc từng tham số trên một dòng và tạo
          đối tượng mới cho mỗi test.
          {p.solution.returns === 'int[]' &&
            (p.solution.unordered
              ? ' Có thể trả về các phần tử theo bất kỳ thứ tự nào.'
              : ' Các phần tử phải đúng thứ tự.')}
        </p>
      )}
      {p.tests
        .filter((t) => t.sample)
        .map((t, i) => (
          <section key={i}>
            <h3>Ví dụ {i + 1}</h3>
            <div className="pair">
              <div>
                Input<pre>{t.input || '(rỗng)'}</pre>
              </div>
              <div>
                Output<pre>{t.expected || '(rỗng)'}</pre>
              </div>
            </div>
          </section>
        ))}
      <hr />
      <small>
        Thời gian {p.time} ms · Python ×3 · Bộ nhớ {p.memory} MB
      </small>
    </article>
  )
}
