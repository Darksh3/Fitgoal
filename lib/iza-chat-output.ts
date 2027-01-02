import { Output } from "ai"
import { z } from "zod"

// Request strict provider-side JSON while retaining the independent reply
// validator for text length, links, phone numbers and canonical navigation.
export function izaStructuredOutput<T extends string>(destinations: [T, ...T[]]) {
  return Output.object({ schema: z.object({
    response: z.string(),
    support: z.boolean(),
    destination: z.enum(destinations).nullable(),
  }).strict() })
}
