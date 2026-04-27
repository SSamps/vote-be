import type { Room } from '../types.js'

const ADJECTIVES: string[] = [
  'bright', 'brave', 'calm', 'daring', 'eager', 'gentle', 'graceful', 'happy',
  'jolly', 'keen', 'kind', 'lively', 'merry', 'noble', 'proud', 'radiant',
  'serene', 'swift', 'vivid', 'warm', 'wise', 'witty', 'bold', 'clever', 'deft',
]

const ANIMALS: string[] = [
  'bear', 'crane', 'deer', 'dolphin', 'eagle', 'falcon', 'finch', 'fox',
  'heron', 'ibis', 'jaguar', 'kestrel', 'kite', 'lark', 'lynx', 'marten',
  'merlin', 'otter', 'owl', 'panther', 'raven', 'robin', 'seal', 'swift',
  'wolf', 'wren',
]

export function assignName(room: Room): string {
  const taken = new Set([...room.participants.values()].map(p => p.name))

  const adjectives = shuffle([...ADJECTIVES])
  const animals = shuffle([...ANIMALS])

  for (const adj of adjectives) {
    for (const animal of animals) {
      const name = `${adj}-${animal}`
      if (!taken.has(name)) return name
    }
  }

  throw new Error('Name pool exhausted — room is full')
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
