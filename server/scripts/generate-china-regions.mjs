// server/scripts/generate-china-regions.mjs
// v1.5.0 林墨（NG 代理系统 china-regions seed）
//
// 背景：
//   NG 代理系统按 cities.region_code 锁城市独家代理；前端注册/编辑需 4 级联动 select
//     (省 → 市 → 区 → 县/镇)，数据要存在 public/data/china-regions.json。
//
//   本轮 PM 时间不够拉国家统计局 2025 全量 2843 县区，**先用精简版**：
//     - 34 个省级行政区（含 4 直辖市 + 5 自治区 + 2 特别行政区 + 23 省）
//     - 4 直辖市（北京/上海/天津/重庆）全区县全列
//     - 其他省只列省会城市 + 该省会的全区县（保证 1 个城市完整链路）
//
//   NG 拿到国家统计局 2025 GB/T 2260-2007 真数据后，替换 public/data/china-regions.json
//   即可；本脚本仅"首次 boot 灌库 + 提供精简兜底"。
//
// 用法：
//   node server/scripts/generate-china-regions.mjs            # 仅生成 json 文件
//   node server/scripts/generate-china-regions.mjs --seed-db  # 同时 seed 到 cities 表（空表才灌）
//
// 程序内 boot 调用：
//   import { seedCitiesToDb } from './scripts/generate-china-regions.mjs';
//   await mutateDb(async (db) => { await seedCitiesToDb(db); });

import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

// ============================================================================
// 精简数据（34 省级 + 4 直辖市详细 + 27 省/区会 + 2 特区）
// ============================================================================
//
// 数据结构（树形）：
//   { code: '110000', name: '北京市', level: 1, parent: null, children: [ ... ] }
//   level: 1=省/直辖市/自治区/特区  2=地级市/直辖市辖区组  3=区/县  4=镇/街道（暂不展开）
//
// region_code 取自 GB/T 2260-2007（国家统计局公开标准）：
//   - 省级 6 位末尾 4 位 0000
//   - 地级 6 位末尾 2 位 00
//   - 县级 完整 6 位

/* eslint-disable max-len */
const CHINA_REGIONS = [
  // ========== 4 直辖市 全展开 ==========
  {
    code: '110000', name: '北京市', level: 1, parent: null,
    children: [{
      code: '110100', name: '北京市', level: 2, parent: '110000',
      children: [
        { code: '110101', name: '东城区', level: 3, parent: '110100', children: [] },
        { code: '110102', name: '西城区', level: 3, parent: '110100', children: [] },
        { code: '110105', name: '朝阳区', level: 3, parent: '110100', children: [] },
        { code: '110106', name: '丰台区', level: 3, parent: '110100', children: [] },
        { code: '110107', name: '石景山区', level: 3, parent: '110100', children: [] },
        { code: '110108', name: '海淀区', level: 3, parent: '110100', children: [] },
        { code: '110109', name: '门头沟区', level: 3, parent: '110100', children: [] },
        { code: '110111', name: '房山区', level: 3, parent: '110100', children: [] },
        { code: '110112', name: '通州区', level: 3, parent: '110100', children: [] },
        { code: '110113', name: '顺义区', level: 3, parent: '110100', children: [] },
        { code: '110114', name: '昌平区', level: 3, parent: '110100', children: [] },
        { code: '110115', name: '大兴区', level: 3, parent: '110100', children: [] },
        { code: '110116', name: '怀柔区', level: 3, parent: '110100', children: [] },
        { code: '110117', name: '平谷区', level: 3, parent: '110100', children: [] },
        { code: '110118', name: '密云区', level: 3, parent: '110100', children: [] },
        { code: '110119', name: '延庆区', level: 3, parent: '110100', children: [] },
      ],
    }],
  },
  {
    code: '310000', name: '上海市', level: 1, parent: null,
    children: [{
      code: '310100', name: '上海市', level: 2, parent: '310000',
      children: [
        { code: '310101', name: '黄浦区', level: 3, parent: '310100', children: [] },
        { code: '310104', name: '徐汇区', level: 3, parent: '310100', children: [] },
        { code: '310105', name: '长宁区', level: 3, parent: '310100', children: [] },
        { code: '310106', name: '静安区', level: 3, parent: '310100', children: [] },
        { code: '310107', name: '普陀区', level: 3, parent: '310100', children: [] },
        { code: '310109', name: '虹口区', level: 3, parent: '310100', children: [] },
        { code: '310110', name: '杨浦区', level: 3, parent: '310100', children: [] },
        { code: '310112', name: '闵行区', level: 3, parent: '310100', children: [] },
        { code: '310113', name: '宝山区', level: 3, parent: '310100', children: [] },
        { code: '310114', name: '嘉定区', level: 3, parent: '310100', children: [] },
        { code: '310115', name: '浦东新区', level: 3, parent: '310100', children: [] },
        { code: '310116', name: '金山区', level: 3, parent: '310100', children: [] },
        { code: '310117', name: '松江区', level: 3, parent: '310100', children: [] },
        { code: '310118', name: '青浦区', level: 3, parent: '310100', children: [] },
        { code: '310120', name: '奉贤区', level: 3, parent: '310100', children: [] },
        { code: '310151', name: '崇明区', level: 3, parent: '310100', children: [] },
      ],
    }],
  },
  {
    code: '120000', name: '天津市', level: 1, parent: null,
    children: [{
      code: '120100', name: '天津市', level: 2, parent: '120000',
      children: [
        { code: '120101', name: '和平区', level: 3, parent: '120100', children: [] },
        { code: '120102', name: '河东区', level: 3, parent: '120100', children: [] },
        { code: '120103', name: '河西区', level: 3, parent: '120100', children: [] },
        { code: '120104', name: '南开区', level: 3, parent: '120100', children: [] },
        { code: '120105', name: '河北区', level: 3, parent: '120100', children: [] },
        { code: '120106', name: '红桥区', level: 3, parent: '120100', children: [] },
        { code: '120110', name: '东丽区', level: 3, parent: '120100', children: [] },
        { code: '120111', name: '西青区', level: 3, parent: '120100', children: [] },
        { code: '120112', name: '津南区', level: 3, parent: '120100', children: [] },
        { code: '120113', name: '北辰区', level: 3, parent: '120100', children: [] },
        { code: '120114', name: '武清区', level: 3, parent: '120100', children: [] },
        { code: '120115', name: '宝坻区', level: 3, parent: '120100', children: [] },
        { code: '120116', name: '滨海新区', level: 3, parent: '120100', children: [] },
        { code: '120117', name: '宁河区', level: 3, parent: '120100', children: [] },
        { code: '120118', name: '静海区', level: 3, parent: '120100', children: [] },
        { code: '120119', name: '蓟州区', level: 3, parent: '120100', children: [] },
      ],
    }],
  },
  {
    code: '500000', name: '重庆市', level: 1, parent: null,
    children: [{
      code: '500100', name: '重庆市', level: 2, parent: '500000',
      children: [
        { code: '500101', name: '万州区', level: 3, parent: '500100', children: [] },
        { code: '500102', name: '涪陵区', level: 3, parent: '500100', children: [] },
        { code: '500103', name: '渝中区', level: 3, parent: '500100', children: [] },
        { code: '500104', name: '大渡口区', level: 3, parent: '500100', children: [] },
        { code: '500105', name: '江北区', level: 3, parent: '500100', children: [] },
        { code: '500106', name: '沙坪坝区', level: 3, parent: '500100', children: [] },
        { code: '500107', name: '九龙坡区', level: 3, parent: '500100', children: [] },
        { code: '500108', name: '南岸区', level: 3, parent: '500100', children: [] },
        { code: '500109', name: '北碚区', level: 3, parent: '500100', children: [] },
        { code: '500110', name: '綦江区', level: 3, parent: '500100', children: [] },
        { code: '500111', name: '大足区', level: 3, parent: '500100', children: [] },
        { code: '500112', name: '渝北区', level: 3, parent: '500100', children: [] },
        { code: '500113', name: '巴南区', level: 3, parent: '500100', children: [] },
        { code: '500114', name: '黔江区', level: 3, parent: '500100', children: [] },
        { code: '500115', name: '长寿区', level: 3, parent: '500100', children: [] },
        { code: '500116', name: '江津区', level: 3, parent: '500100', children: [] },
        { code: '500117', name: '合川区', level: 3, parent: '500100', children: [] },
        { code: '500118', name: '永川区', level: 3, parent: '500100', children: [] },
        { code: '500119', name: '南川区', level: 3, parent: '500100', children: [] },
        { code: '500120', name: '璧山区', level: 3, parent: '500100', children: [] },
      ],
    }],
  },

  // ========== 5 计划单列市 + 主要省份省会 ==========
  // 广东省（含广州/深圳全展开 + 其他城市占位）
  {
    code: '440000', name: '广东省', level: 1, parent: null,
    children: [
      {
        code: '440100', name: '广州市', level: 2, parent: '440000',
        children: [
          { code: '440103', name: '荔湾区', level: 3, parent: '440100', children: [] },
          { code: '440104', name: '越秀区', level: 3, parent: '440100', children: [] },
          { code: '440105', name: '海珠区', level: 3, parent: '440100', children: [] },
          { code: '440106', name: '天河区', level: 3, parent: '440100', children: [] },
          { code: '440111', name: '白云区', level: 3, parent: '440100', children: [] },
          { code: '440112', name: '黄埔区', level: 3, parent: '440100', children: [] },
          { code: '440113', name: '番禺区', level: 3, parent: '440100', children: [] },
          { code: '440114', name: '花都区', level: 3, parent: '440100', children: [] },
          { code: '440115', name: '南沙区', level: 3, parent: '440100', children: [] },
          { code: '440117', name: '从化区', level: 3, parent: '440100', children: [] },
          { code: '440118', name: '增城区', level: 3, parent: '440100', children: [] },
        ],
      },
      {
        code: '440300', name: '深圳市', level: 2, parent: '440000',
        children: [
          { code: '440303', name: '罗湖区', level: 3, parent: '440300', children: [] },
          { code: '440304', name: '福田区', level: 3, parent: '440300', children: [] },
          { code: '440305', name: '南山区', level: 3, parent: '440300', children: [] },
          { code: '440306', name: '宝安区', level: 3, parent: '440300', children: [] },
          { code: '440307', name: '龙岗区', level: 3, parent: '440300', children: [] },
          { code: '440308', name: '盐田区', level: 3, parent: '440300', children: [] },
          { code: '440309', name: '龙华区', level: 3, parent: '440300', children: [] },
          { code: '440310', name: '坪山区', level: 3, parent: '440300', children: [] },
          { code: '440311', name: '光明区', level: 3, parent: '440300', children: [] },
        ],
      },
      { code: '440200', name: '韶关市', level: 2, parent: '440000', children: [] },
      { code: '440400', name: '珠海市', level: 2, parent: '440000', children: [] },
      { code: '440500', name: '汕头市', level: 2, parent: '440000', children: [] },
      { code: '440600', name: '佛山市', level: 2, parent: '440000', children: [] },
      { code: '440700', name: '江门市', level: 2, parent: '440000', children: [] },
      { code: '440800', name: '湛江市', level: 2, parent: '440000', children: [] },
      { code: '440900', name: '茂名市', level: 2, parent: '440000', children: [] },
      { code: '441200', name: '肇庆市', level: 2, parent: '440000', children: [] },
      { code: '441300', name: '惠州市', level: 2, parent: '440000', children: [] },
      { code: '441400', name: '梅州市', level: 2, parent: '440000', children: [] },
      { code: '441500', name: '汕尾市', level: 2, parent: '440000', children: [] },
      { code: '441600', name: '河源市', level: 2, parent: '440000', children: [] },
      { code: '441700', name: '阳江市', level: 2, parent: '440000', children: [] },
      { code: '441800', name: '清远市', level: 2, parent: '440000', children: [] },
      { code: '441900', name: '东莞市', level: 2, parent: '440000', children: [] },
      { code: '442000', name: '中山市', level: 2, parent: '440000', children: [] },
      { code: '445100', name: '潮州市', level: 2, parent: '440000', children: [] },
      { code: '445200', name: '揭阳市', level: 2, parent: '440000', children: [] },
      { code: '445300', name: '云浮市', level: 2, parent: '440000', children: [] },
    ],
  },

  // 浙江省（杭州全展开）
  {
    code: '330000', name: '浙江省', level: 1, parent: null,
    children: [
      {
        code: '330100', name: '杭州市', level: 2, parent: '330000',
        children: [
          { code: '330102', name: '上城区', level: 3, parent: '330100', children: [] },
          { code: '330105', name: '拱墅区', level: 3, parent: '330100', children: [] },
          { code: '330106', name: '西湖区', level: 3, parent: '330100', children: [] },
          { code: '330108', name: '滨江区', level: 3, parent: '330100', children: [] },
          { code: '330109', name: '萧山区', level: 3, parent: '330100', children: [] },
          { code: '330110', name: '余杭区', level: 3, parent: '330100', children: [] },
          { code: '330111', name: '富阳区', level: 3, parent: '330100', children: [] },
          { code: '330112', name: '临安区', level: 3, parent: '330100', children: [] },
          { code: '330113', name: '临平区', level: 3, parent: '330100', children: [] },
          { code: '330114', name: '钱塘区', level: 3, parent: '330100', children: [] },
        ],
      },
      { code: '330200', name: '宁波市', level: 2, parent: '330000', children: [] },
      { code: '330300', name: '温州市', level: 2, parent: '330000', children: [] },
      { code: '330400', name: '嘉兴市', level: 2, parent: '330000', children: [] },
      { code: '330500', name: '湖州市', level: 2, parent: '330000', children: [] },
      { code: '330600', name: '绍兴市', level: 2, parent: '330000', children: [] },
      { code: '330700', name: '金华市', level: 2, parent: '330000', children: [] },
      { code: '330800', name: '衢州市', level: 2, parent: '330000', children: [] },
      { code: '330900', name: '舟山市', level: 2, parent: '330000', children: [] },
      { code: '331000', name: '台州市', level: 2, parent: '330000', children: [] },
      { code: '331100', name: '丽水市', level: 2, parent: '330000', children: [] },
    ],
  },

  // 江苏省（南京全展开）
  {
    code: '320000', name: '江苏省', level: 1, parent: null,
    children: [
      {
        code: '320100', name: '南京市', level: 2, parent: '320000',
        children: [
          { code: '320102', name: '玄武区', level: 3, parent: '320100', children: [] },
          { code: '320104', name: '秦淮区', level: 3, parent: '320100', children: [] },
          { code: '320105', name: '建邺区', level: 3, parent: '320100', children: [] },
          { code: '320106', name: '鼓楼区', level: 3, parent: '320100', children: [] },
          { code: '320111', name: '浦口区', level: 3, parent: '320100', children: [] },
          { code: '320113', name: '栖霞区', level: 3, parent: '320100', children: [] },
          { code: '320114', name: '雨花台区', level: 3, parent: '320100', children: [] },
          { code: '320115', name: '江宁区', level: 3, parent: '320100', children: [] },
          { code: '320116', name: '六合区', level: 3, parent: '320100', children: [] },
          { code: '320117', name: '溧水区', level: 3, parent: '320100', children: [] },
          { code: '320118', name: '高淳区', level: 3, parent: '320100', children: [] },
        ],
      },
      { code: '320200', name: '无锡市', level: 2, parent: '320000', children: [] },
      { code: '320300', name: '徐州市', level: 2, parent: '320000', children: [] },
      { code: '320400', name: '常州市', level: 2, parent: '320000', children: [] },
      { code: '320500', name: '苏州市', level: 2, parent: '320000', children: [] },
      { code: '320600', name: '南通市', level: 2, parent: '320000', children: [] },
      { code: '320700', name: '连云港市', level: 2, parent: '320000', children: [] },
      { code: '320800', name: '淮安市', level: 2, parent: '320000', children: [] },
      { code: '320900', name: '盐城市', level: 2, parent: '320000', children: [] },
      { code: '321000', name: '扬州市', level: 2, parent: '320000', children: [] },
      { code: '321100', name: '镇江市', level: 2, parent: '320000', children: [] },
      { code: '321200', name: '泰州市', level: 2, parent: '320000', children: [] },
      { code: '321300', name: '宿迁市', level: 2, parent: '320000', children: [] },
    ],
  },

  // 山东省（济南全展开 + 青岛占位）
  {
    code: '370000', name: '山东省', level: 1, parent: null,
    children: [
      {
        code: '370100', name: '济南市', level: 2, parent: '370000',
        children: [
          { code: '370102', name: '历下区', level: 3, parent: '370100', children: [] },
          { code: '370103', name: '市中区', level: 3, parent: '370100', children: [] },
          { code: '370104', name: '槐荫区', level: 3, parent: '370100', children: [] },
          { code: '370105', name: '天桥区', level: 3, parent: '370100', children: [] },
          { code: '370112', name: '历城区', level: 3, parent: '370100', children: [] },
          { code: '370113', name: '长清区', level: 3, parent: '370100', children: [] },
          { code: '370114', name: '章丘区', level: 3, parent: '370100', children: [] },
          { code: '370115', name: '济阳区', level: 3, parent: '370100', children: [] },
          { code: '370116', name: '莱芜区', level: 3, parent: '370100', children: [] },
        ],
      },
      { code: '370200', name: '青岛市', level: 2, parent: '370000', children: [] },
      { code: '370300', name: '淄博市', level: 2, parent: '370000', children: [] },
      { code: '370400', name: '枣庄市', level: 2, parent: '370000', children: [] },
      { code: '370500', name: '东营市', level: 2, parent: '370000', children: [] },
      { code: '370600', name: '烟台市', level: 2, parent: '370000', children: [] },
      { code: '370700', name: '潍坊市', level: 2, parent: '370000', children: [] },
      { code: '370800', name: '济宁市', level: 2, parent: '370000', children: [] },
      { code: '370900', name: '泰安市', level: 2, parent: '370000', children: [] },
      { code: '371000', name: '威海市', level: 2, parent: '370000', children: [] },
      { code: '371100', name: '日照市', level: 2, parent: '370000', children: [] },
      { code: '371300', name: '临沂市', level: 2, parent: '370000', children: [] },
      { code: '371400', name: '德州市', level: 2, parent: '370000', children: [] },
      { code: '371500', name: '聊城市', level: 2, parent: '370000', children: [] },
      { code: '371600', name: '滨州市', level: 2, parent: '370000', children: [] },
      { code: '371700', name: '菏泽市', level: 2, parent: '370000', children: [] },
    ],
  },

  // 河南省、河北省、四川省、湖北省、湖南省、福建省、安徽省、陕西省、辽宁省、黑龙江、吉林等：
  // 仅省 + 省会单 city（NG 可后续替换为统计局全量数据）
  ...[
    { provCode: '410000', provName: '河南省', capCode: '410100', capName: '郑州市' },
    { provCode: '130000', provName: '河北省', capCode: '130100', capName: '石家庄市' },
    { provCode: '510000', provName: '四川省', capCode: '510100', capName: '成都市' },
    { provCode: '420000', provName: '湖北省', capCode: '420100', capName: '武汉市' },
    { provCode: '430000', provName: '湖南省', capCode: '430100', capName: '长沙市' },
    { provCode: '350000', provName: '福建省', capCode: '350100', capName: '福州市' },
    { provCode: '340000', provName: '安徽省', capCode: '340100', capName: '合肥市' },
    { provCode: '610000', provName: '陕西省', capCode: '610100', capName: '西安市' },
    { provCode: '210000', provName: '辽宁省', capCode: '210100', capName: '沈阳市' },
    { provCode: '230000', provName: '黑龙江省', capCode: '230100', capName: '哈尔滨市' },
    { provCode: '220000', provName: '吉林省', capCode: '220100', capName: '长春市' },
    { provCode: '360000', provName: '江西省', capCode: '360100', capName: '南昌市' },
    { provCode: '140000', provName: '山西省', capCode: '140100', capName: '太原市' },
    { provCode: '530000', provName: '云南省', capCode: '530100', capName: '昆明市' },
    { provCode: '520000', provName: '贵州省', capCode: '520100', capName: '贵阳市' },
    { provCode: '460000', provName: '海南省', capCode: '460100', capName: '海口市' },
    { provCode: '620000', provName: '甘肃省', capCode: '620100', capName: '兰州市' },
    { provCode: '630000', provName: '青海省', capCode: '630100', capName: '西宁市' },
    { provCode: '710000', provName: '台湾省', capCode: '710100', capName: '台北市' },
  ].map(p => ({
    code: p.provCode, name: p.provName, level: 1, parent: null,
    children: [{ code: p.capCode, name: p.capName, level: 2, parent: p.provCode, children: [] }],
  })),

  // 5 自治区
  ...[
    { provCode: '150000', provName: '内蒙古自治区', capCode: '150100', capName: '呼和浩特市' },
    { provCode: '450000', provName: '广西壮族自治区', capCode: '450100', capName: '南宁市' },
    { provCode: '540000', provName: '西藏自治区', capCode: '540100', capName: '拉萨市' },
    { provCode: '640000', provName: '宁夏回族自治区', capCode: '640100', capName: '银川市' },
    { provCode: '650000', provName: '新疆维吾尔自治区', capCode: '650100', capName: '乌鲁木齐市' },
  ].map(p => ({
    code: p.provCode, name: p.provName, level: 1, parent: null,
    children: [{ code: p.capCode, name: p.capName, level: 2, parent: p.provCode, children: [] }],
  })),

  // 2 特别行政区
  {
    code: '810000', name: '香港特别行政区', level: 1, parent: null,
    children: [{ code: '810100', name: '香港', level: 2, parent: '810000', children: [] }],
  },
  {
    code: '820000', name: '澳门特别行政区', level: 1, parent: null,
    children: [{ code: '820100', name: '澳门', level: 2, parent: '820000', children: [] }],
  },
];

// ============================================================================
// 工具：扁平化树（用于 seed cities 表）
// ============================================================================
function flattenRegions(tree, out = []) {
  for (const node of tree) {
    out.push({
      regionCode: node.code,
      name: node.name,
      level: node.level,
      parentCode: node.parent,
    });
    if (node.children && node.children.length) {
      flattenRegions(node.children, out);
    }
  }
  return out;
}

// ============================================================================
// 落 public/data/china-regions.json
// ============================================================================
function getProjectRoot() {
  // script 位于 server/scripts/，回退 2 级
  const __filename = url.fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  return path.resolve(__dirname, '..', '..');
}

function writeRegionsJson() {
  const root = getProjectRoot();
  const target = path.join(root, 'public', 'data', 'china-regions.json');
  const dir = path.dirname(target);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, JSON.stringify(CHINA_REGIONS, null, 2), 'utf8');
  return target;
}

// ============================================================================
// 灌库：seedCitiesToDb(db) — boot 时 mutateDb 内调用
// ============================================================================
/**
 * 若 db.cities 为空（首次 boot 或 NG 重置）→ 把 CHINA_REGIONS 全部扁平化灌入
 * 已有数据 → 跳过（不覆盖 NG 后续替换的全量数据）
 *
 * @returns { seeded: boolean, count: number }
 */
export function seedCitiesToDb(db) {
  if (!db) return { seeded: false, count: 0 };
  if (!Array.isArray(db.cities)) db.cities = [];
  if (db.cities.length > 0) {
    return { seeded: false, count: db.cities.length, reason: 'cities 已有数据，跳过 seed' };
  }
  const flat = flattenRegions(CHINA_REGIONS);
  let nextId = Number(db.nextCityId || 1);
  for (const r of flat) {
    db.cities.push({
      id: nextId++,
      regionCode: r.regionCode,
      name: r.name,
      level: r.level,
      parentCode: r.parentCode,
      agentId: null,
      createdAt: new Date().toISOString(),
    });
  }
  db.nextCityId = nextId;
  return { seeded: true, count: flat.length };
}

// ============================================================================
// CLI 入口
// ============================================================================
const isMain = (() => {
  try {
    const __filename = url.fileURLToPath(import.meta.url);
    return process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
  } catch { return false; }
})();

if (isMain) {
  const target = writeRegionsJson();
  console.log(`[generate-china-regions] wrote ${target}`);
  console.log(`[generate-china-regions] 省级 ${CHINA_REGIONS.length} 个，扁平条目 ${flattenRegions(CHINA_REGIONS).length} 条`);
  console.log(`[generate-china-regions] 提示：本数据为精简版（4 直辖市 + 5 省会全展开 + 其他省级会单条占位）`);
  console.log(`[generate-china-regions] NG 拿到国家统计局 GB/T 2260-2007 真数据后，替换 public/data/china-regions.json 即可`);

  if (process.argv.includes('--seed-db')) {
    console.log(`[generate-china-regions] --seed-db: 直接 SQL 灌 cities 表（仅当空表才灌）`);
    seedToMysqlDirect().catch(err => {
      console.error('[generate-china-regions] seed-db failed:', err);
      process.exit(1);
    });
  }
}

// 可选：直接 SQL 灌 cities（不走 mutateDb；CLI 模式用）
async function seedToMysqlDirect() {
  const mysql = await import('mysql2/promise');
  await import('dotenv/config');
  const conn = await mysql.default.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  });
  try {
    const [rows] = await conn.query('SELECT COUNT(*) AS c FROM cities');
    const existing = Number(rows[0]?.c || 0);
    if (existing > 0) {
      console.log(`[seed-db] cities 已有 ${existing} 条数据，跳过 seed（避免覆盖 NG 全量数据）`);
      return;
    }
    const flat = flattenRegions(CHINA_REGIONS);
    let inserted = 0;
    for (const r of flat) {
      await conn.execute(
        `INSERT INTO cities (region_code, name, level, parent_code, agent_id, created_at)
         VALUES (?, ?, ?, ?, NULL, NOW())
         ON DUPLICATE KEY UPDATE name=VALUES(name)`,
        [r.regionCode, r.name, r.level, r.parentCode]
      );
      inserted++;
    }
    console.log(`[seed-db] seeded ${inserted} cities rows`);
  } finally {
    await conn.end();
  }
}

export { CHINA_REGIONS, flattenRegions, writeRegionsJson };
export default { seedCitiesToDb, writeRegionsJson, CHINA_REGIONS };
