import { useEffect, useMemo } from 'react'
import { FIRST } from '../lib/first'
import { AVID_FIGURE } from './characters'
import { Companion } from './Companion'
import { AvidEmblem } from './marks'
import { useAvid } from './stand'

/** Avid, on the desktop's home page: the whole picture, decisions and what waits for the manager */
export function AvidHome() {
  const { open, setOpen, at, put, called } = useAvid(), place = useMemo(() => ({ open, setOpen, at, put, called }), [open, setOpen, at, put, called])
  useEffect(() => { useAvid.setState({ here: true }); return () => useAvid.setState({ here: false }) }, [])
  return <Companion id="avid" who={AVID_FIGURE} emblem={<AvidEmblem size={64} />} hello="سلام، من آوید هستم. دربارهٔ پروژه‌ها از من بپرسید." offers={FIRST} place={place} />
}
