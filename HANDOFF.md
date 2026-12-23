# OmniNxt Stereo 研习台 · 交接日志

目标是对零经验使用者提供可亲手操作、会解释错误的中文分步学习环境。独立目录 StereoLab，父目录有用户原始交接包，请原样保留。本项目没有接管实机或写入飞控的接口。

## 2026-12-23 · 可接手版本 v0.6.0

先读[联调手册、排故练习和测试证据](docs/V6.md)。基线 b143efa，9f1a757 确定第六版范围和依赖隔离，d3a9865 接入 Linux、PX4、MAVLink、动力学和机载日志，5d11617 加入本地配对、装配快照、界面、自检及端到端回归。发布时调整双航次对齐控件，补充从真实 ULog 采集的对照截图。

- Windows 入口为项目根目录 `Start-SITL.cmd`。上级目录和 release 内的 HTML 保持一致，SHA256 为 `203980111CEC8C93A180533AB46F7DF359EDC56854D581FD60DCBAAC254FC247`。继续复用原浏览器存档键。仅手动双击 HTML 时运行离线课程，SITL 需要启动器的临时配对。交接包按 v0.6.0 标签归档，第三方二进制和运行环境由首次启动准备。
- `sitl/prepare.py` 固定八个包的校验值，包括 PX4 1.18.0 官方容器层、QGC 5.1.5、QEMU 和 Debian 启动文件。`sitl/boot.py` 打包内存文件系统并启动无持久磁盘的 QEMU。中文路径下的 GStreamer 插件发现失败已通过将 QGC 放在 LOCALAPPDATA 的专用目录解决。这台电脑实测 WHPX。若上游镜像轮换，请核验来源、更新 URL 和摘要并做全新安装回归。
- `src/bridge.ts` 从当前飞机与已生效参数导出装配快照。`sitl/server.py` 将会话限制到回环地址并校验配对令牌。`sitl/session.py` 中转 QGC、接收真实执行器输出、发送指令并停止 logger 后取回 ULog。`sitl/plant.py` 负责 4 ms 刚体积分、传感器和失效路径。机型 10016 固定，其他 22 项按白名单传入。内存实例每航次重建。QGC 的临时修改不会回写教学设置。
- `src/Sitl.tsx` 复用机体、三维场景和摇杆，显示模型与 PX4 估计。运行期间保留当前飞机并限制切站。`sitl/analysis.py` 用 pyulog 解析二进制话题、事件、应答与初始参数。`src/ULogs.tsx` 提供六步学习、十一组曲线、双航次事件对齐及笔记。若扩展字段，请同时核对单位、方向、缺失话题、来源说明和旧日志兼容。仅使用首个实例，长航次和短时峰值需用原始数据复核。
- 依次执行 `npm.cmd ci`、`npm.cmd run check`、`.\Start-SITL.cmd --check`、`npm.cmd run test:sitl`。手作全流程另用 `npm.cmd run test:full` 生成 `test-results/handmade.json`，再执行 `node tests/live.mjs --handmade`。联调测试前关闭其他模拟器和 QGC，不并行运行多个 PX4。QGC 使用官方桌面可执行文件和 Qt 离屏模式，检查 UDP 回包、心跳和参数，不覆盖人工逐菜单操作。普通用户启动会显示桌面窗口。
- 本轮通过 28 项单测、77 步 191 操作、五个排故练习、原有工作台和飞行回归、四档布局、启动器自检、手作存档联调。使用此前逐件装配生成的测试档，导入后复紧 M1。实测正常起降、M1 反桨越界、缺相与接收机及视觉线中断、降落速度单变量复飞，完成 ULog 保存、下载、导入、按事件对照和笔记验证。测试档与用户学习档案隔离。排故对齐样式调整后重新构建，并用两组实测日志复查四档宽度。
- 本地 `.runtime/logs` 留四份示例及快照。测试文件在 `.runtime/test-logs`。不要提交用户日志、含令牌的地址、上级实物研究资料或第三方运行文件。后续可优先验证纯软件 TCG、增加实际机型标定和动态电源模型，再考虑在用户选择后将 QGC 参数变化回写到教学存档。

## 2026-12-22 · 历史基线 v0.5.0

先看[第五版首飞手册与五个排故练习](docs/V5.md)。基线是第四版 3120c95。72fca70 记录版本资料和验收目标，e6a8eb1 实现参数、校准、硬件检查和飞行动力学，51e7bda 接入用户飞机、地面站和端到端测试，e42dac9 加入解锁快照、信号线磨损失联和电机滑块响应，806010e 修正告警样式及接地显示并加测鼠标操纵。

- 离线入口为上级目录 OmniNxt Stereo.html。仓库 release 下文件 SHA256 为 `23A53672350570E9F586233B9F6BB45938BC7A7D3FD3D3E57DD8B540D3A67F0D`，与上级入口一致。交接包由 v0.5.0 标签归档。构建和回归使用 Windows、Node.js 24、Chrome，请在仓库内执行 npm.cmd ci 后运行 npm.cmd run check。使用 npm.cmd run test:full 复跑完整装配。不要打包个人文件、学习档案和上级目录的实物研究资料。
- `src/main.tsx` 保持 omninxt-class-1 和 version 1。plane 和 demo 分别增加可选 controller。无此字段时沿用现有飞机并初始化未刷写状态。切站重置模拟电源、临时桨、摇杆与飞行器解锁状态。改动线束后重新确认失联和点动。正式版保留旧版学习档案兼容，开发阶段未带解锁快照的临时飞行日志不符合最终日志格式，测试期间不要替换正在回读的 HTML。
- `src/avionics.ts` 定义 23 项参数、即时生效与需重启的值、每机备份、通道转换、装配及带载核验。修改参数集合时需同步考虑 validValues、备份与日志快照的迁移。复用 airframe.ts 的 service 和台架网络。飞控方向、姿态增益、扭矩、受损线束、接收机、实际输出映射与桨型都会改变检查或响应。
- `src/Ground.tsx` 管理视图、连接和解锁报告。`src/Setup.tsx` 包含各设置页、发射机和执行器。`src/RigView.tsx` 提供校准姿态、线束绘制和点动转速。`src/Hangar.tsx` 复用渲染器、部件与线束，并加入独立训练场。确保同一时间只有一个 Three.js 查看器占用共享渲染器。
- `src/Fly.tsx` 提供本地计划、仪表、滑动解锁、鼠标和键盘。失焦暂停，结束时写回日志和磨损。`src/dynamics.ts` 使用 50 Hz 积分、5 Hz 常规采样、逐秒检查受振断续。每机保存最近五个航次，快照排除 controller、笔记和旧日志，避免递归。`src/Review.tsx` 支持八组联动曲线、故障事件、三维回放、轨迹、双航次参数差异及 JSON/CSV。日志必须通过 validLog，尤其避免终止和定时采样落在同一时刻产生重复帧。
- 回归已跑 npm.cmd run check 和 npm.cmd run test:full。25 个单元测试、原 77 步 191 操作、五道排故、旧存档、四档布局、三站联调、完整机械装配和手作 34 根线。完整模式由 tests/aircraft.mjs 在 test-results 下写入测试用 handmade.json，再由 tests/ground.mjs --handmade 通过档案页导入，复紧 M1 后从刷写开始。独立样机另跑。两个流程均检查错板型、采样中断、遥控行程/映射/断联、输出错配、正常飞行、反桨失稳、回放、导出及存档恢复。最后针对告警和鼠标交互重建并单独复跑单测和地面站脚本。发布截图来自断网实测的手工装机档。
- 边界和后续工作。当前为原创教学仿真，未运行真实固件或 SITL。机体刚性、气动、地面接触、视觉定位、滤波和电池模型均有简化。尚无真实 ULog 解码、完整 QGC 菜单、真实串口或射频链路。未在实体移动设备或真机验证。后续可优先增加仿真传感器噪声与估计器残差、模式开关通道、跨航次耗电和日志区间放大。扩展采样字段前先给已发布日志做显式迁移和回读测试。

## 2026-12-22 · 历史基线 v0.4.0

- 第四版的任务是从空底板逐件安装，在同一架飞机上走线、测量、上电、发现故障和返修。先读 [第四版流程与边界](docs/V4.md)。版本起点 4008d2e，2950ca0 记录验收与工程资料，400ca83 建立受力和电气模型，4d50987 连通三个工位，ff8ec3d 补入按压施拧、表面吸附、局部查看和离线端到端测试。
- 离线入口仍为父目录 OmniNxt Stereo.html，仓库 release 下为相同字节。SHA256 为 `B7CAEB4E1481F306696F01DBD6D22308BED8E5C4A03CDA8850BB3C124F4FF68B`。交接 ZIP 由 v0.4.0 标签归档。实物研究材料与个人文件继续仅保留在本地原位置。
- `src/main.tsx` 维持 `omninxt-class-1` 与 version 1，新增可选 plane、demo、sample。plane 与 demo 各自含部件、同一份 rig、朝向、耐久周期、检查标记和记录。原 rig、shop、课程 index 和 wires 仍分别保存。前三版不带新字段时从空底板开新档。第三版独立工坊可以显式复制到本机。改装会清除已通过的台架项目，记录读数不会。联调状态不保留电源、临时表笔、发射机操作与视角。
- `src/airframe.ts` 从课程的位置清单导出 38 个部件与 28 个螺钉孔位，处理依赖、不可孤立的线和扎带、扭矩、振动、损耗、电源、输出映射与信号。更新课程时同步检查 `src/RigView.tsx` 的机体集合与部件坐标。飞控旋转会改变针脚与碰撞网格。`src/clearance.ts` 在结构三角面上查询最近的固定点。`src/fabrication.ts` 的采样路径同时用于长度、干涉与损耗，线材和螺钉的扩展字段兼容第三版。`src/circuit.ts` 仅在传入台架参数时接入额外等效负载。
- `src/Aircraft.tsx` 处理装配及拆装，`src/RigLab.tsx` 处理本机和旧版的线材、螺钉与仪表，`src/Bench.tsx` 处理联调。三处共用 `RigView`。测试入口为 `npm.cmd run check`，另用 `npm.cmd run test:full` 完成耗时较长的全手工线束测试。请先执行构建，并分别执行两项以免共用截图目录互相覆盖。测试使用 Chrome 本地文件与断网浏览器环境。
- 已通过 17 个单元测试、77 步 191 个课程动作、五道故障、往期接线与归档、390/1024/1280/1920 四档宽度。短回归从底板安装所有机械位置、绑扎并制作首根线，再用独立样机跑台架。另跑完整模式，逐根选点、裁线、手动加热或压接与插接 34 根线，验证扭矩不足锁止、复紧、振动、十项台架记录、拆线缺相、JSON 恢复、磨断和换料。最后补充的隔离显示、扎带近景和机身随姿态倾转经过短回归验证。
- 后续适合继续完善线束成束、多根线共用限位、扎带座可达性、松弛分配与基础材料数据。当前单线按虚拟座吸附，耐久按批次结算。电机测试核对低阻端点和相序，未运行 PX4 或真实传感器，未验证真机、实体移动设备或材料寿命。样机参考线存在有意保留的碰撞。不能把十项检测记录视作放飞许可。

## 2026-12-22 · 历史基线 v0.3.0

- 先读 [整机工坊说明与边界](docs/V3.md)。本轮以 2100a27 为起点，72b1f05 留存设计资料，0e05100 加入材料、端接、电路和碰撞计算，46f51be 加入整机交互，32a2df9 处理近景、改接、模型施焊、夹线案例和测试。旧版主线、电路工坊均保留。
- 发布入口为上级目录 OmniNxt Stereo.html，仓库内 release 同名文件与它一致。SHA256 为 `8499DDF082DC926AED6060ED809BA8D3F047B345A32906CFFF1381A38049C576`。交接包由 v0.3.0 标签导出，内含源码、说明、测试、截图和离线 HTML。原始实物资料继续仅保留本地。
- `src/fabrication.ts` 建模线材、焊点、压接、插接、实际导电路径及 28 个紧固件轴线。`src/clearance.ts` 对同一套三维几何建立三角面包围盒树，另用轴线、线半径和旋转包络检测干涉。`src/circuit.ts` 多一个可选电源端，旧课程行为保留。`src/Task.tsx` 对适用的课程错件给出孔位相关计算。
- `src/RigView.tsx` 复用 WebGL 渲染器、取整机局部坐标、投影手柄和相机。`src/RigLab.tsx` 处理工序、工位导航、撤销、恢复、故障与仪表。`src/rig.css` 管理页面布局。`src/main.tsx` 继续使用 omninxt-class-1 和 version 1，通过新增可选 rig 兼容 V1/V2，数据结构见 validRig。切勿用 V2 分组规则验证 V3 自由接线。
- npm.cmd run check 已通过 12 个单元测试、77 步 191 项课程、第二版 5 道排故、整机回归及四档宽度布局。新增的 tests/rig.mjs 在断网 Chrome 中直接操作发布 HTML，另已复跑信号线压接、USB 插接、焊盘按压、返修、剪裁、单端移位、夹线复查、带电保护和档案回读。测试截图落在 test-results。未做实体移动设备或真实飞控验证。
- 后续可先加可编辑零件基准与物料尺寸，进一步校核真实机架孔位和可用空间。当前孔深与线径有练习设定，机械模型覆盖线束、旋转预留区和指定孔位，未实现真实螺纹和线束力学。继续细化压接模具、烙铁轨迹、退针、扎带和弯曲半径会比新增固定题更直接。

## 2026-12-22 · 历史基线 v0.2.0

- 本版重点是直接在模型上拖装、往返接线与排查实接故障。请先读 [第二版技术说明与故障实例](docs/V2.md)。原始调研记录和 v0.1.0 基线保留在下文。
- 提交顺序为 3ec842d 设计记录、9145260 电路求解和测试、0cea650 模型装配与三维线束、f19d834 工坊及存档、ae25f48 换针和指示灯。源码和图文、发布文件在同一版本标签下。
- 入口仍是上级目录的 OmniNxt Stereo.html。npm.cmd run build 会同时更新仓库的 release/OmniNxt Stereo.html。两份发布文件 SHA256 均为 `8E74426ADFCF13A63E7F8AFE5A79F005301A41B180F1CBA28DDF2CDDC1A5A404`。本地交接 ZIP 用 git archive 从 v0.2.0 生成，解压后可直接打开 release 下的 HTML。
- 已通过 npm.cmd run check。7 项单元测试通过。Chrome 离线走完 77 步、191 个计分动作，五道排故题分别验证异常、修复、复测与供电指示。另测实际焊盘拖线、改接、带电锁定、表笔跨区、接触不良、断供恢复、V1 半关导入、V2 错线刷新与工坊存档、390/1024/1280/1920 四档布局。未在实体移动端或真实飞控上测试。
- 保持主线步骤顺序与 version 1。旧档没有 wires 时才按已完成步骤补线。打开 v2 档案时不可无条件重新生成，避免丢错线或已返修的焊桥。独立练习使用临时副本，工坊用 shop 字段。更新练习时同时维护 tests/circuit.test.mjs、tests/offline.mjs 和 tests/workshop.mjs。
- 后续可优先补实物机械尺寸、锁扣与压接工艺、手动走线和避障、限流及电容充放电瞬态。需要实物证据才能把示意的电源、孔距或端子位置改成实机结论。不要把未知接收机或载板参数写死为通用要求。

## 2026-12-21 · 第一次资料核对

- [HKUST 项目](https://hkust-aerial-robotics.github.io/OmniNxt/) [论文 IV-A 与图 10](https://hkust-aerial-robotics.github.io/OmniNxt/static/pdfs/OmniNxt.pdf#page=8) 中图的 Stereo 为 D435，使用外置 IMU，Kalibr 联合标定。四鱼眼的 Virtual Stereo 和 L515 另属不同构型。
- [上游 README](https://github.com/HKUST-Aerial-Robotics/OmniNxt/tree/79ce1d4b69a5a8c861417716adaac00c2bc6f594) 明确 6S、Nxt-FC、Orin NX、定制架、XI35 护圈选项和两档电机，没有 Stereo 专用紧固件表、转接线表或可直接照抄的配置。
- 用仓库公开访问码查看 [Fusion](https://a360.co/3vK6dJd) 模型树，包含 XI35_base_frame_FastLAB_V2.0_HORI、XI35Protector、NxtPX4、4IN1_LDO、4 个 ODDITYRC2006_3、4 个 3.5Inch_propeller、Multi-fisheye、Jeston Orin Nx assemble、6mm_plastic_post、M3X35mm:3 至 :7。选中 :3 可见板间柱。该模型为四鱼眼版。STEP 需要邮件转换，没有提交个人数据。不能将其等同于 Stereo 的加工图，也不能把 35 mm 柱当作电机螺丝。
- 用户资料中能看到 Holybro KakuteH7 V1.3 和 RadioLink 字样，电调及接收机子型号、桨径、供电均待核。保留为版本分流提示，禁止把练习针序移植到这台机。交接 ZIP 内旧委托与本次开发目标不同，未上传或重发照片。
- 资料本地缓存位于相邻 tmp，运行不依赖它。打包将内联脚本与样式，移动单文件即可离线使用。

## 历史基线 v0.1.0

截至 2026-12-21，单文件主线 9 章 77 步，共 191 个计分操作。前 53 步为装配，后 24 步为调试与断电复盘。23 类图鉴，每类有自测。91 个独立场景对象，部分为总成。11 组接线，34 对端子，7 个仪表场景。开发提交记录见 git log --oneline。项目不依赖上游仓库或外部 CDN。

- 用户入口在上级目录 OmniNxt Stereo.html。源码在本目录，进入项目后用 Node 24.19.0、npm 11.17.0。
- 本机已有依赖。干净环境先运行 npm.cmd ci，再运行 npm.cmd run dev。开发地址默认为 http://127.0.0.1:5173/ 。改动后运行 npm.cmd run check，构建会覆盖上级单文件。不要只改 dist 或发布 HTML。
- npm.cmd run build 执行 TypeScript、Vite、inline.mjs，将脚本、样式、第三方许可内联。因离线交付，构建报告会提示单包大于 500 kB。lucide-react 的 use client 提示不影响纯前端应用。
- npm.cmd test 运行课程约束。npm.cmd run test:offline 用本机 Chrome 无头独立上下文，屏蔽网络读发布文件，以页面交互走完主线。npm.cmd run test:layout 检查四种视口与隐藏恢复。若本机仅安装 Edge，可在 PowerShell 中设置 $env:CHANNEL = 'msedge'。测试截图写入 test-results，docs 下保留发布时截屏，下一轮按需更新。
- 最近完整验证通过。包括错误选择、过长螺钉、拖放、撤销、刷新续关、错接 VBAT、针脚翻面、通断及电流孔误操作、对频时序、双摇杆、失联与电机反转复测、导入导出与实物笔记恢复。视口 390×844、1024×768、1280×720、1920×1080。移动端仅做布局冒烟，完整通关按桌面鼠标验证。
- 发布文件 SHA256 为 1E0BA93F5C41B46D3E8850173C6681D3ECEC39853A1C871C3189053B3662F0D4。入口图见 [README](README.md)。

### 代码地图

| 位置 | 内容 |
| --- | --- |
| src/model.ts | Three.js 参数化场景、材质、零件局部原点与爆炸向量。坐标 +Y 向上，+Z 机头，机体右侧为 −X。位置单位按 mm 的量级示意。 |
| src/Scene.tsx | 共享渲染器、缩略图、相机、射线拾取、遮挡隐藏、投影标注和装配目标。按对象合并同材质网格。 |
| src/parts.ts | 23 类资料与 26 个来源，级别是论文、清单、参考构型或本课选型。 |
| src/course.ts | 主线顺序和问题数据。place 的第一项是正确选件，展示时打乱。wire 以功能名判定。built(i) 按此前步骤生成场景。 |
| src/Task.tsx | 拖装、连线、表笔、校准、摇杆、电机、数据流交互。 |
| src/Panels.tsx | 7 个设备设置练习，前置在对应核对题之前。通过 course.ts 的 labs 映射关联，调整标题要同步检查。 |
| src/Pinout.tsx、Guide.tsx | 板端视角与术语。 |
| src/main.tsx | 导航、图鉴、手册、档案和主线/单练区分。 |
| src/style.css、lab.css | 基础样式、工位样式与响应式布局。 |
| tests | 数据约束、离线回归、响应式检查。 |

### 进度兼容

当前 localStorage 键 omninxt-class-1，version 为 1。index 是从零起算的主线步骤，done 是已通过的动作编号，接线可乱序，其他按顺序。learned 是图鉴答对的部件 ID，notes 保存各部件的个人记录，log 保存最近 500 条记录，guide 是提示开关。临时训练不改主线，只记录日志。后续调整步骤顺序、题数或 unit 时先实现版本迁移，优先改为稳定步骤 ID。不要用清空旧档解决兼容问题。

### 证据与选型边界

- [Nxt-FC](https://github.com/HKUST-Aerial-Robotics/Nxt-FC) 提及 RC_PORT_CONFIG、MAV_0_CONFIG 和 TELEM2。量产 [NxtPX4v2](https://micoair.com/flightcontroller_nxtpx4v2/) 接口按 [正面](https://micoair.com/wp-content/uploads/2024/03/NxtPX4v2-Ports-Top.png) 与 [背面](https://micoair.com/wp-content/uploads/2024/03/NxtPX4v2-Ports-Bottom.png) 图。TELEM1 对应 UART 的描述在仓库和量产板资料中不一致，未用于课程链路。TELEM2 为 UART4，RC 为 UART5。无板载罗盘。
- [D435 图纸](https://www.realsenseai.com/wp-content/uploads/2026/03/RealSense-D400-Series-Datasheet-Mar-2026.pdf#page=139) 后孔 M3，孔距 45 mm，最大旋入 3 mm。M3×5 对 3 mm 支架只为演算。不能将孔距当作双目基线。
- 选 [GEPRC SPEEDX2 1804 2450KV](https://geprc.com/product/geprc-speedx2-1804-2450kv-3450kv-motor/) 作为 README 电机档位示例。M2×6 或 M2×8 随件信息不构成任何机架的选长结论。课中允许旋入 2–3 mm 为虚拟题设。
- [MicoAir AM32 55A](https://micoair.com/en/docs/esc/55a-am32-esc) 与 [AT9S + R12DSM](https://www.radiolink.com/en/r12dsm_faq) 为选定教学配置，非论文确认物料。12V 载板练习、独立稳压、XT60、电容、支架与布局均要据实物二次设计。
- [PX4 执行器](https://docs.px4.io/main/en/config/actuators)、[接收机](https://docs.px4.io/main/en/config/radio)、[保护逻辑](https://docs.px4.io/main/en/config/safety) 等参考 main 分支，真实设置必须固定固件、QGC 和板卡版本后复核。学习应用中的模拟设置不代表原版软件界面，也不会写入硬件。
- 仅在本地阅读用户交接文档与图片，无原照或用户对话打包进应用。临时资料目录 ../tmp 为本次调研缓存，包含论文、板图以及上游浅克隆。git 部分克隆未成功取回论文 blob，后改从项目站 PDF 阅读，浅克隆不用于构建。

### 第一版留存的下一轮优先级（电气部分已在 v0.2.0 推进）

1. **实物和版本**。获取 Stereo 专用 CAD 或在用户提供的实物上确认尺寸、机架板厚、孔距、螺纹和最大安全伸入量。优先记录电机孔与夹层、支柱有效深度、相机支架截面。分开维护参考方案和实验室 Kakute 方案。真实 ESC、RX、载板及电池标记未确认前，保留待核。
2. **机械细化**。独立建模护圈固定件、主机与载板、桨毂双螺钉、散热与风扇线、存储和无线网卡、热缩及端子锁扣。现有 3D 路径、孔位与电子件封装有简化和可能的干涉。底座、支架、部分锁固件为几何示意，不能导出加工。用实际尺寸更新模型并增加旋入、净空与干涉判定。
3. **电气验证**。现阶段按预定路径判题，测量是预设故障。下一步可引入可编辑网络、每芯的压接和退针、不同插座方向、实际接错后随测点变化的读数。电机三相换序允许作为不同初始排列，单独复测旋向。当前强制 A/B/C 同名只为教学记录。
4. **调试深度**。目前是脚本式离线练习，未模拟焊料热过程、射频、真实电压电流、PX4 控制环或飞行动力学。可先加入只读 ULog 复盘、SITL 单独工程、离线双目与 IMU 时间戳样本、校准质量诊断。没有实机验收、真实失联动作验证、Stereo-VINS 工程移植或试飞结论。
5. **回归**。新增练习同步修改 tests/offline.mjs，特别覆盖撤销、半关读档、版本迁移和错误选项。保留无桨测试先于装桨的测试约束。每轮补充本文件并做本地 Git 提交。
