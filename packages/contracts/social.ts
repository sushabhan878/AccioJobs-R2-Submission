import type { Bucket } from './index.ts'
export interface Pick {
  innings: number
  over: number
  bucket: Bucket
  status: 'pending' | 'settled' | 'void'
  points: number | null
}
export interface Standing {
  userId: string
  rank: number
  name: string
  points: number
  exactHits: number
}
export interface Board {
  gameId: number
  leaderboard: Standing[]
  me?: Standing
}
export interface ChatMessage {
  id: string
  name: string
  text: string
  createdAt: string
}
export interface Auth {
  token: string
  user: { name: string; id: string; role: 'admin' | 'fan' }
}
export interface Answer {
  evidence?: { stat: string }
  answer: string
  asOfSeq: number
  supported: boolean
  innings: number
}
