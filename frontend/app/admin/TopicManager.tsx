import { useState } from 'react'
import { type Topic, topicLabel } from '../topics'

export default function TopicManager({
  topics,
  save,
}: {
  topics: Topic[]
  save: (id: number, data: FormData) => Promise<boolean>
}) {
  const [selected, select] = useState<number | null>(null)
  const topic = topics.find((t) => t.id === selected)
  return (
    <section className="topic-manager">
      <div className="admin-line">
        <h1>프로젝트 주제</h1>
        {selected === null && (
          <button className="solid" onClick={() => select(0)}>
            주제 추가
          </button>
        )}
      </div>
      {selected === null ? (
        topics.map((t) => (
          <div className="admin-line project-row" key={t.id}>
            <div>
              <strong>{topicLabel(t)}</strong>
              <p>{t.description}</p>
            </div>
            <button aria-label={t.title + ' 수정'} onClick={() => select(t.id)}>
              수정
            </button>
          </div>
        ))
      ) : (
        <form
          className="admin-editor mt-6"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await save(selected, new FormData(e.currentTarget))) select(null)
          }}
        >
          <label>
            차수 (특별 프로젝트는 비워 두세요)
            <input
              type="number"
              min="1"
              max="999"
              name="number"
              defaultValue={topic?.number ?? ''}
              placeholder="특별 프로젝트"
            />
          </label>
          <label>
            주제명
            <input required name="title" maxLength={60} defaultValue={topic?.title} />
          </label>
          <label>
            소개
            <textarea
              required
              name="description"
              rows={3}
              maxLength={300}
              defaultValue={topic?.description}
            />
          </label>
          {topic && <p>저장하면 이 주제에 연결된 모든 프로젝트에 반영돼요.</p>}
          <div className="flex justify-end gap-5">
            <button type="button" onClick={() => select(null)}>
              취소
            </button>
            <button className="solid">저장</button>
          </div>
        </form>
      )}
    </section>
  )
}
