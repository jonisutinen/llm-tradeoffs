import type { Params } from './params'

export interface Scenario { id: string; name: string; summary: string; facts: string[]; params: Params }

const speeds = { mainTtft: 1, mainTps: 80, cheapTtft: 0.6, cheapTps: 150, prefillTps: 20_000, cachedPrefill: 0.1, retrievalSec: 0.3, toolSec: 0.5 }
const base: Params = {
  requests: 20_000, ownDocs: 0, sets: 1, corpus: 120_000, instructions: 1_500, question: 150, answer: 350, updates: 8,
  maxWait: 20, minAccuracy: 0.85, errorCost: 0,
  main: 'claude-sonnet-5-6', cheap: 'claude-haiku-5-5',
  thinking: 300, activeHours: 220, mainAccuracy: 0.95, cheapAccuracy: 0.85, catchRate: 0.6, falseAlarm: 0.05,
  retrieved: 4_000, recall: 0.92, changedShare: 0.1,
  agentSteps: 5, toolTokens: 1_500, stepOutput: 200, agentRecall: 0.95, upkeep: 50,
  ...speeds,
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'manual', name: 'Questions about a manual',
    summary: 'Support staff ask questions about one 200-page product manual.',
    facts: ['An invented but ordinary workload. Every number is a starting point.'],
    params: base,
  },
  {
    id: 'receipts', name: 'Reading receipts',
    summary: 'A receipt vault turns photos of Finnish shop receipts into structured data, one receipt per request.',
    facts: [
      'Document size, 594 tokens: mean over the 18 synthetic receipt images in an unpublished benchmark, using the published rule of one token per 28 x 28 pixel patch. A phone photo costs more.',
      'Instructions, 620 tokens: the benchmark prompt and JSON schema, 1,541 characters at 2.5 characters a token.',
      'Answer, 260 tokens: mean length of the 18 correct answers as compact JSON, same conversion.',
      'Volume, accuracy, thinking and the cost of a mistake are placeholders. The benchmark has not had its first paid run, so there is no measured accuracy to quote.',
    ],
    params: { ...base, requests: 2_000, ownDocs: 1, corpus: 594, instructions: 620, question: 0, answer: 260, updates: 0, maxWait: 20, minAccuracy: 0.9, errorCost: 0.1, cheapAccuracy: 0.8, catchRate: 0.9, retrieved: 4_000 },
  },
  {
    id: 'contracts', name: 'Contract review overnight',
    summary: 'Every contract is read once, in full, and the summary is needed by morning.',
    facts: ['An invented but ordinary workload. Every number is a starting point.', 'A review has to read the whole contract, so search and tools are assumed to miss a lot, and a wrong summary is hard to catch automatically.'],
    params: { ...base, requests: 5_000, ownDocs: 1, corpus: 60_000, instructions: 3_000, question: 0, answer: 1_500, thinking: 1_000, updates: 0, maxWait: 86_400, minAccuracy: 0.9, errorCost: 0, cheapAccuracy: 0.75, catchRate: 0.4, recall: 0.5, agentRecall: 0.7 },
  },
  {
    id: 'code', name: 'Questions about a codebase',
    summary: 'Developers ask about a repository several times larger than any context window.',
    facts: ['An invented but ordinary workload. Every number is a starting point.'],
    params: { ...base, requests: 6_000, corpus: 4_000_000, instructions: 3_000, question: 200, answer: 800, thinking: 800, updates: 400, maxWait: 90, minAccuracy: 0.85, errorCost: 1, recall: 0.7, agentRecall: 0.92, agentSteps: 10, toolTokens: 2_500, changedShare: 0.01 },
  },
]
export const DEFAULT = SCENARIOS[0]
