// HSTS on every answer of the backend (K21 B4): `register()` runs before the app is built, so the header reaches every route,
// whatever order Medusa mounts the admin and the API router in. See src/http/hsts.ts.
import { installHsts } from "./src/http/hsts"

export function register() {
  installHsts()
}

// Uncomment this file to enable instrumentation and observability using OpenTelemetry
// Refer to the docs for installation instructions: https://docs.medusajs.com/learn/debugging-and-testing/instrumentation

// import { registerOtel } from "@medusajs/medusa"
// // If using an exporter other than Zipkin, require it here.
// import { ZipkinExporter } from "@opentelemetry/exporter-zipkin"

// // If using an exporter other than Zipkin, initialize it here.
// const exporter = new ZipkinExporter({
//   serviceName: 'my-medusa-project',
// })

// export function register() {  (with OpenTelemetry: call installHsts() inside it too)
//   registerOtel({
//     serviceName: 'medusajs',
//     // pass exporter
//     exporter,
//     instrument: {
//       http: true,
//       workflows: true,
//       query: true
//     },
//   })
// }