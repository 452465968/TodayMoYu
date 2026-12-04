# 今天摸了吗 · 网页版

一个纯静态网页应用：把上班时间实时折算成钱。支持电脑、平板、手机自适应布局。

## 数据边界（重要）

- 工资、工作时间、午休、调休日期、暂停记录、主题与小数位等个人数据**只保存在当前浏览器的 localStorage**，键名为 `moyu_webapp_cfg` / `moyu_webapp_state`。
- 页面**没有**任何后端接口、账号、统计脚本、CDN 字体或第三方资源；不会上传、同步或存储个人数据到云端。
- 清除浏览器数据 / 更换设备 / 无痕模式关闭后数据会消失。可用「设置 → 本地数据 → 导出备份」保存为 `.json`，换设备后用「导入备份」恢复（导入/导出都只在本机文件与浏览器之间完成）。
- 服务器只提供静态文件；服务端日志不会包含个人配置内容。

## 目录

```
webapp/
  index.html    # 页面结构
  styles.css    # Apple 风格设计令牌与响应式布局
  engine.js     # 折算算法（从 web/preview.html 抽取，与桌面 core.py 同源）
  app.js        # 交互、设置持久化、导入导出
  serve.py      # 本地预览服务器（仅静态文件）
deploy/
  nginx.conf          # 普通服务器部署
  nginx-docker.conf   # 容器内 nginx 配置
  Dockerfile
  docker-compose.yml
```

## 本地预览

```bash
cd 今天摸了吗
python3 webapp/serve.py            # 打开 http://127.0.0.1:8000/
python3 webapp/serve.py --port 9000 --open
```

也可以直接双击 `webapp/index.html` 使用（部分浏览器对 `file://` 的 localStorage 限制较严，推荐用本地服务器）。

## 部署到服务器（nginx）

1. 上传静态文件：

```bash
sudo mkdir -p /var/www/todaymoyu
sudo cp -r webapp /var/www/todaymoyu/
sudo chown -R www-data:www-data /var/www/todaymoyu
```

2. 复制 `deploy/nginx.conf` 到 `/etc/nginx/sites-available/todaymoyu`，修改 `server_name` 与 `root`，启用站点：

```bash
sudo ln -s /etc/nginx/sites-available/todaymoyu /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

3. 建议用 certbot 开启 HTTPS：

```bash
sudo certbot --nginx -d moyu.example.com
```

配置中没有 `proxy_pass` 或上传接口；服务器只负责返回 HTML/CSS/JS 静态文件。

## 部署到服务器（Docker）

在项目根目录（`webapp/` 与 `deploy/` 所在目录）执行：

```bash
docker compose -f deploy/docker-compose.yml up -d --build
# 打开 http://服务器IP:8080/
```

需要自定义域名与 HTTPS 时，在前置 nginx / 反代层配置 TLS，容器本身只监听 80。

## 适配范围

- 桌面（≥901px）：主数据与概览双栏，顶部固定玻璃导航。
- 平板（681–900px）：主数据单栏，概览双栏。
- 手机（≤680px）：全单栏，按钮整行，导航独占一行，对话框从底部弹出。
- 触控目标不小于 44px；支持 `prefers-reduced-motion` / `prefers-reduced-transparency` / `prefers-contrast`。
