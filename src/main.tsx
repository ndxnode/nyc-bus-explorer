import { createRoot } from 'react-dom/client'
import App from './App'
import { read } from './data'
import { natural } from './model'
import type { Index } from './model'
import './style.css'
import './map.css'
import './reports.css'
import './responsive.css'

const root = createRoot(document.getElementById('root')!)
async function start() {
  try {
    const index = await read<Index>('index')
    index.routes.sort(natural)
    root.render(<App index={index} />)
  } catch {
    root.render(
      <div className="startup" role="alert">
        Couldn’t load the bus directory.{' '}
        <button className="btn" onClick={start}>
          Try again
        </button>
      </div>,
    )
  }
}
void start()
