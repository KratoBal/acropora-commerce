import { MedusaService } from "@medusajs/framework/utils"

import TestMail from "./models/test-mail"

export type TestMailInput = {
  template: string
  trigger_type?: string | null
  resource_type?: string | null
  resource_id?: string | null
  idempotency_key?: string | null
  to: string
  subject: string
  text: string
  html?: string | null
}

/** What a sending path needs: keep one mail. `kept: false` when its key is already kept (a retry). */
export interface TestMailCollector {
  capture(input: TestMailInput): Promise<{ id: string; kept: boolean }>
}

class TestMailModuleService extends MedusaService({ TestMail }) implements TestMailCollector {
  async capture(input: TestMailInput): Promise<{ id: string; kept: boolean }> {
    const keptAlready = async () =>
      input.idempotency_key
        ? (await this.listTestMails({ idempotency_key: input.idempotency_key }, { select: ["id"], take: 1 }))[0]
        : undefined
    const existing = await keptAlready()
    if (existing) return { id: existing.id, kept: false }
    try {
      return { id: (await this.create(input)).id, kept: true }
    } catch (error) {
      // two sends of one key at once: the unique index refuses the second, and the first one's row is the answer
      const raced = await keptAlready()
      if (raced) return { id: raced.id, kept: false }
      throw error
    }
  }

  private async create(input: TestMailInput) {
    return await this.createTestMails({
      template: input.template,
      trigger_type: input.trigger_type ?? null,
      resource_type: input.resource_type ?? null,
      resource_id: input.resource_id ?? null,
      idempotency_key: input.idempotency_key ?? null,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html ?? null,
    })
  }
}

export default TestMailModuleService
