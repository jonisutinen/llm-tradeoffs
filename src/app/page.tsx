import { App } from '../ui/App'
export default function Page() { return <App buildDate={process.env.NEXT_PUBLIC_BUILD_DATE!} /> }
