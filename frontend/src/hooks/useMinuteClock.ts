import { useEffect, useState } from 'react'

/** Milliseconds in a minute: hours change by the minute. */
const MINUTE_MS = 60_000

/**
 * The current time, renewed at each new minute while the component is shown: "open" turns to "closed" on its own when
 * the sheet stays open past closing time.
 */
export function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      setNow(new Date())
      timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS))
    }
    timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS))
    return () => clearTimeout(timer)
  }, [])
  return now
}
