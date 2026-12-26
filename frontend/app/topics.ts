export type Topic = { id: number; number: number | null; title: string; description: string }
export function topicLabel(topic: Topic) {
  return (topic.number === null ? '특별' : topic.number + '차') + ' · ' + topic.title
}
export function projectTopic(topics: Topic[], id: number) {
  const topic = topics.find((t) => t.id === id)
  return topic ? topicLabel(topic) : '프로젝트'
}
