import SupportPage from './Support'

export default function Page() {
  const contact = process.env.ARCHIVE_CONTACT?.match(/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/)?.[0]
  return <SupportPage contact={contact} />
}
