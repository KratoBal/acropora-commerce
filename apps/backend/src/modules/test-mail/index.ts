import { Module } from "@medusajs/framework/utils"

import TestMailModuleService from "./service"

export const TEST_MAIL_MODULE = "test_mail"

export default Module(TEST_MAIL_MODULE, {
  service: TestMailModuleService,
})
