# v1.5.0 china-regions 数据替换手册

林墨 / 2026-05-28

## 当前精简版数据

`public/data/china-regions.json` 当前为**精简版**：

- **34 个省级行政区**：23 省 + 4 直辖市 + 5 自治区 + 2 特别行政区
- **4 直辖市**（北京/上海/天津/重庆）全区县完整展开
- **5 个主要省份的省会**（广东广州/深圳、浙江杭州、江苏南京、山东济南）全区县展开
- 其他省的省会城市以单条 city 占位，没有区县

扁平条目数：约 **243 条**（4 直辖市约 64 + 主要省会区县约 39 + 其他 city 占位）。

## 何时替换为全量数据

NG 在生产部署前**必须**替换为国家统计局 GB/T 2260-2007 全量数据（2843 县区）。
路径：

```
public/data/china-regions.json  (替换为全量)
```

## 替换步骤

1. **下载全量数据**（任选一源）：
   - 国家统计局：https://www.stats.gov.cn/sj/tjbz/tjyqhdmhcxhfdm/
   - GitHub 镜像（推荐）：https://github.com/modood/Administrative-divisions-of-China
   - 阿里云 OSS 公开数据集

2. **格式校验**：必须符合本项目 schema：
   ```json
   [
     {
       "code": "110000",
       "name": "北京市",
       "level": 1,
       "parent": null,
       "children": [
         {
           "code": "110100",
           "name": "北京市",
           "level": 2,
           "parent": "110000",
           "children": [
             {"code": "110101", "name": "东城区", "level": 3, "parent": "110100", "children": []}
           ]
         }
       ]
     }
   ]
   ```
   - `code`：6 位 GB/T 2260 编码
   - `level`：1=省级 / 2=地级 / 3=县级
   - `parent`：父节点 code（顶层为 null）
   - `children`：数组，无子节点用 `[]`

3. **替换文件**：
   ```bash
   # 替换前备份
   cp public/data/china-regions.json public/data/china-regions.json.bak
   # 用新数据覆盖
   cp <你的全量数据>.json public/data/china-regions.json
   ```

4. **重新 seed cities 表**（仅在测试库；生产不可清表）：
   ```bash
   # 仅当 cities 表是空表时才会真灌库
   node server/scripts/generate-china-regions.mjs --seed-db
   ```
   注：当前 `seedCitiesToDb` 与 CLI `--seed-db` 都有"已有数据则跳过"保护，
   生产升级建议用 admin 后台增量补行（韩明的 admin tab 已支持手动 CRUD）。

5. **前端联动验证**：打开 admin → 代理管理 → 4 级联动 select 应出现 2843 县区。

## 注意事项

- **不要直接 INSERT** 到生产 cities 表 — 已有数据被覆盖会丢 `agent_id` 锁定关系。
  必须走 UPSERT（generate-china-regions.mjs `--seed-db` 已用 ON DUPLICATE KEY）。
- 港澳台行政区划编码（71/81/82 开头）某些数据源缺失，按需补齐。
- 替换前先在 admin 后台导出 cities 表（保留 agent_id 映射），替换后回填。
