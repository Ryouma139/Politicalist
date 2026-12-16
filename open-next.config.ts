import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// OpenNext（Next.js を Cloudflare Workers で動かすアダプター）の設定。既定のまま使う。
// ページはログイン状態で表示が変わるため、すべてリクエストごとに作っており、ISR のキャッシュ（R2 など）は使っていない。
export default defineCloudflareConfig();
