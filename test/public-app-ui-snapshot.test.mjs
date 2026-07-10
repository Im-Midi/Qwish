// test/public-app-ui-snapshot.test.mjs — REMOVED (2026-05-31, 柯林 测试清理批 C)
//
// 历史：本文件是 2026-05-23 从 public-app-security 拆出的「Week 1 UI 重写前」快照断言，
// 重写（calm-island 改版）后全部 test.skip（~19-21 个），零保护、纯假绿噪音。
//
// 本批正式废弃：UI 快照断言已与现行界面脱节，留着只会让人误以为有 UI 回归保护。
// XSS/转义类断言（真正在跑的）都在 test/public-app-xss.test.mjs，未受影响。
// 未来若要重建 UI 回归基线，应基于现行界面重写，而非解封这些过时 skip。
//
// 不再注册任何 test()。注：Windows 环境无法稳定 unlink（见项目第 1/18 坑），
// 故以「空内容文件」方式退役而非物理删除；PM 可在 Windows 下手动删除本文件。
