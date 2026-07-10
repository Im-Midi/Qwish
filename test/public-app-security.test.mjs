// test/public-app-security.test.mjs — REMOVED (2026-05-31, 柯林 测试清理批 C)
//
// 历史：本文件在 2026-05-23 Phase 5 已被拆分为 public-app-xss + public-app-ui-snapshot，
// 之后仅留一个空 test() 占位（零断言 = 假绿噪音）。
//
// 本批（v1.7.x 测试补强）正式废弃：所有有效的 XSS/转义断言都在 test/public-app-xss.test.mjs。
// 不再注册任何 test()，本文件不向 node --test 贡献任何用例。
//
// 注：Windows 环境无法稳定 unlink（见项目第 1/18 坑），故以「空内容文件」方式退役而非物理删除。
//     PM 若在 Windows 下方便，可手动删除本文件，不影响任何测试。
