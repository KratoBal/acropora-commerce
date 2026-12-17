import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { COMMERCE_SETTINGS_MODULE } from "../../../../modules/commerce-settings"
import type { CommerceSettingsService } from "../../../../modules/commerce-settings/accessor"
import { MAIL_EVENTS, mailEventState } from "../../../../workflows/utils/webshop-mail/events"

/**
 * GET /admin/webshop-mail/events
 *
 * The customer mail events and their switches (card cdb171a9; the "Értesítések" page in the OS). One item per event:
 * `id`, `label`, `templates` (the OS template names the Szerkeszt button opens), the setting `key` that holds the switch (written with
 * `POST /admin/commerce-settings`, 1 or 0), the effective state `enabled` and where it comes from (`source`: `setting` is the owner's row,
 * `env` the environment switch of a mail that has one, `default` no switch at all: the mail goes), and `env_switch` (the variable's NAME, never a value).
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const settings = req.scope.resolve<CommerceSettingsService>(COMMERCE_SETTINGS_MODULE)
  const events = await Promise.all(
    MAIL_EVENTS.map(async (event) => {
      const state = await mailEventState(settings, event)
      return {
        id: event.id,
        label: event.label,
        templates: event.templates,
        key: event.settingKey,
        enabled: state.enabled,
        source: state.source,
        env_switch: event.envSwitch,
      }
    })
  )
  res.json({ events })
}
