import { MedusaService } from "@medusajs/framework/utils"

import SutyerakConversation from "./models/sutyerak-conversation"

/** The table only: every read and write is in `workflows/utils/sutyerak/conversations.ts`, because a write has to look at the customer's row in the same statement. */
class SutyerakConversationModuleService extends MedusaService({ SutyerakConversation }) {}

export default SutyerakConversationModuleService
