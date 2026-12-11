import { type RefObject, useLayoutEffect } from 'react'

/**
 * Gives the element of `ref` its scrollbar's kept room (`scrollbar-gutter: stable`) as `--scrollbar-gutter`, in
 * pixels: for its content to give back as much of its own margin. Zero where the scrollbar is drawn over the content
 * (phones, some Macs).
 */
export function useScrollbarGutter(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = ref.current
    if (element !== null) {
      element.style.setProperty('--scrollbar-gutter', `${element.offsetWidth - element.clientWidth}px`)
    }
  }, [ref])
}
