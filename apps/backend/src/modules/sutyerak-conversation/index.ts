import { Module } from "@medusajs/framework/utils"

import SutyerakConversationModuleService from "./service"

export const SUTYERAK_CONVERSATION_MODULE = "sutyerak_conversation"

export default Module(SUTYERAK_CONVERSATION_MODULE, {
  service: SutyerakConversationModuleService,
})
