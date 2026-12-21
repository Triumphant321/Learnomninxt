# OmniNxt Stereo 研习台 · 交接日志

目标是对零经验使用者提供可亲手操作、会解释错误的中文分步学习环境。独立目录 StereoLab，父目录有用户原始交接包，请原样保留。本项目没有接管实机或写入飞控的接口。

## 2026-12-21 · 第一次资料核对

- [HKUST 项目](https://hkust-aerial-robotics.github.io/OmniNxt/) [论文 IV-A 与图 10](https://hkust-aerial-robotics.github.io/OmniNxt/static/pdfs/OmniNxt.pdf#page=8) 中图的 Stereo 为 D435，使用外置 IMU，Kalibr 联合标定。四鱼眼的 Virtual Stereo 和 L515 另属不同构型。
- [上游 README](https://github.com/HKUST-Aerial-Robotics/OmniNxt/tree/79ce1d4b69a5a8c861417716adaac00c2bc6f594) 明确 6S、Nxt-FC、Orin NX、定制架、XI35 护圈选项和两档电机，没有 Stereo 专用紧固件表、转接线表或可直接照抄的配置。
- 用仓库公开访问码查看 [Fusion](https://a360.co/3vK6dJd) 模型树，包含 XI35_base_frame_FastLAB_V2.0_HORI、XI35Protector、NxtPX4、4IN1_LDO、4 个 ODDITYRC2006_3、4 个 3.5Inch_propeller、Multi-fisheye、Jeston Orin Nx assemble、6mm_plastic_post、M3X35mm:3 至 :7。选中 :3 可见板间柱。该模型为四鱼眼版。STEP 需要邮件转换，没有提交个人数据。不能将其等同于 Stereo 的加工图，也不能把 35 mm 柱当作电机螺丝。
- 用户资料中能看到 Holybro KakuteH7 V1.3 和 RadioLink 字样，电调及接收机子型号、桨径、供电均待核。保留为版本分流提示，禁止把练习针序移植到这台机。交接 ZIP 内旧委托与本次开发目标不同，未上传或重发照片。
- 资料本地缓存位于相邻 tmp，运行不依赖它。打包将内联脚本与样式，移动单文件即可离线使用。
