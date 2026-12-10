import { Hand, Search, Star, X } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlacesState } from '../hooks/usePlaces.ts'
import { PAPER_CARD, PRINTED_LABEL } from '../lib/paperStyles.ts'
import { shownCategory } from '../lib/placeCategories.ts'
import { placesMatching } from '../lib/placeSearch.ts'
import { isTouchScreen } from '../lib/screen.ts'
import { cn } from '../lib/utils.ts'
import type { Place } from '../models/place.ts'
import { LockedPlacesNotice } from './PlaceDraftCards.tsx'
import { PlaceDot } from './PlaceIcon.tsx'

/** Props of {@link PlaceSearchBar}. */
type PlaceSearchBarProps = {
  /** The user's places in the country, searched by name. */
  places: PlacesState
  /** Called with the place chosen in the list. */
  onChoose: (place: Place) => void
  /** Called when the user chooses to place a point on the map themselves. */
  onPick: () => void
  /** Called when the list opens or closes: on a phone, the country's drawer folds out of its way. */
  onOpenChange: (open: boolean) => void
}

/**
 * The search bar over a country's map: it finds the user's places by name, from the first letter, and always ends on
 * "Place a point on the map myself". Arrow keys move through the list, Enter chooses, Escape closes it. A visitor, or
 * an account not active, is told why instead.
 */
export function PlaceSearchBar({ places, onChoose, onPick, onOpenChange }: PlaceSearchBarProps) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [open, setOpenState] = useState(false)
  const [active, setActive] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const optionId = (index: number) => `${listId}-${index}`

  const locked = places.kind === 'locked'
  const found = places.kind === 'ready' ? placesMatching(places.places, query) : []
  // The places found, then "Place a point myself": what the arrow keys go through.
  const choices: (Place | 'pick')[] = locked ? [] : [...found, 'pick']

  const setOpen = (next: boolean) => {
    setOpenState(next)
    setActive(-1)
    onOpenChange(next)
  }
  const choose = (choice: Place | 'pick') => {
    setOpen(false)
    setQuery('')
    inputRef.current?.blur()
    if (choice === 'pick') {
      onPick()
    } else {
      onChoose(choice)
    }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && open) {
      // Closes the list only: the page would otherwise go back to the globe.
      event.preventDefault()
      setOpen(false)
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && choices.length > 0) {
      event.preventDefault()
      if (!open) {
        setOpen(true)
      }
      const step = event.key === 'ArrowDown' ? 1 : -1
      // From none, down goes to the first, up to the last.
      setActive((current) =>
        current < 0 ? (step > 0 ? 0 : choices.length - 1) : (current + step + choices.length) % choices.length,
      )
    } else if (event.key === 'Enter' && open && choices.length > 0) {
      event.preventDefault()
      choose(choices[Math.max(active, 0)])
    }
  }

  return (
    <div
      className={cn(
        'absolute inset-x-2.5 top-[calc(0.625rem+env(safe-area-inset-top,0px))] z-10',
        'sm:inset-x-auto sm:top-4 sm:left-[328px] sm:w-[min(32rem,calc(100%-328px-1rem))] 2xl:left-[368px] 2xl:w-[min(32rem,calc(100%-368px-1rem))]',
      )}
    >
      <div className={cn(PAPER_CARD, 'flex items-center gap-2 p-0 pr-1 pl-3.5 shadow-xl')}>
        <Search aria-hidden className="size-4 shrink-0 text-card-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={t('placeSearch.label')}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          placeholder={t('placeSearch.placeholder')}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(-1)
            if (!open) {
              setOpen(true)
            }
          }}
          onKeyDown={onKeyDown}
          className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-card-foreground outline-none pointer-fine:text-sm placeholder:text-card-muted-foreground"
        />
        {query !== '' && (
          <button
            type="button"
            aria-label={t('placeSearch.clear')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-card-foreground/8"
          >
            <X aria-hidden className="size-4" />
          </button>
        )}
      </div>

      {open && (
        // Pressed, the list keeps the focus in the field: a blur would close it before the click lands.
        <div
          onMouseDown={(event) => event.preventDefault()}
          className={cn(PAPER_CARD, 'mt-2 max-h-[min(28rem,calc(100dvh-8rem))] overflow-y-auto p-2 shadow-xl')}
        >
          {locked ? (
            <div className="p-1.5">
              <LockedPlacesNotice />
            </div>
          ) : (
            <>
              <Message places={places} query={query} found={found.length} />
              {found.length > 0 && <p className={cn(PRINTED_LABEL, 'px-2 pt-1.5 pb-1')}>{t('placeSearch.mine')}</p>}
              <ul id={listId} role="listbox" aria-label={t('placeSearch.label')}>
                {found.map((place, index) => (
                  <Option key={place.id} id={optionId(index)} active={active === index} onChoose={() => choose(place)}>
                    <PlaceDot category={place.category} small />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <span className="truncate">{place.name}</span>
                        {place.mustDo && (
                          <Star
                            aria-label={t('places.mustDo')}
                            role="img"
                            className="size-3 shrink-0 fill-ink text-ink"
                          />
                        )}
                      </span>
                      <span className="block text-xs text-card-muted-foreground">
                        {t(`places.category.${shownCategory(place.category)}`)}
                      </span>
                    </span>
                  </Option>
                ))}
                <Option
                  id={optionId(found.length)}
                  active={active === found.length}
                  onChoose={() => choose('pick')}
                  separated
                >
                  <Hand aria-hidden className="mx-1 size-4 shrink-0" />
                  <span className="min-w-0">
                    <span className="block font-semibold">{t('placeSearch.pick')}</span>
                    <span className="block text-xs text-card-muted-foreground">
                      {t(isTouchScreen() ? 'placeSearch.tipTouch' : 'placeSearch.tipMouse')}
                    </span>
                  </span>
                </Option>
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// What the list says above its options: how to search, that nothing matches, or that the places are not there.
function Message({ places, query, found }: { places: PlacesState; query: string; found: number }) {
  const { t } = useTranslation()
  let text = null
  if (places.kind === 'loading') {
    text = t('places.loading')
  } else if (places.kind === 'failed') {
    text = t('places.unavailable')
  } else if (query.trim() === '') {
    text = t('placeSearch.hint')
  } else if (found === 0) {
    text = t('placeSearch.none')
  }
  return text === null ? null : <p className="px-2 py-2 text-[0.8125rem] text-card-muted-foreground">{text}</p>
}

type OptionProps = {
  id: string
  active: boolean
  onChoose: () => void
  separated?: boolean
  children: ReactNode
}

function Option({ id, active, onChoose, separated = false, children }: OptionProps) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      onClick={onChoose}
      className={cn(
        'flex min-h-12 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-card-foreground/8',
        active && 'bg-card-foreground/8 outline-2 -outline-offset-2 outline-ring',
        separated && 'mt-1 border-t border-card-foreground/12 pt-2',
      )}
    >
      {children}
    </li>
  )
}
