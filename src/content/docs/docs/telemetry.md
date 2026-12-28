---
title: Telemetry
description: "Send traces, metrics and logs of a review to your own OpenTelemetry collector. Off by default, and no code or prompt leaves unless you open it."
---

Starting in 0.17.0, Kerpeten can send what a review did to your own [OpenTelemetry](https://opentelemetry.io) collector: how long each stage took, what the models used, which calls failed and how many findings came out. It is off until you turn it on, and it goes nowhere but to the address you give.

```sh
export KERPETEN_TELEMETRY=otlp
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
export OTEL_RESOURCE_ATTRIBUTES=team=payments,deployment.environment.name=ci
kerpeten review --dry-run
```

Nothing about telemetry is read from `.kerpeten.yml`: a repository cannot turn it on or change where it goes.

## Traces

One review is one trace: a span for the review, one for each stage, one for each reviewer part and judged finding, and below them every model call and tool call. Parts or findings that share one model session are spans inside the span of that session. Extra reviews have stages of their own, and their spans and findings carry `kerpeten.extra_review.name`.

## Settings

| Variable | What it does |
| --- | --- |
| `KERPETEN_TELEMETRY` | `otlp` turns telemetry on; unset or `off` is off |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | The address of the collector. Required: there is no default |
| `OTEL_EXPORTER_OTLP_HEADERS` | Headers for the collector, such as `Authorization=Bearer%20<key>` |
| `OTEL_EXPORTER_OTLP_TIMEOUT` | How long one request may take, in milliseconds (default 4000) |
| `OTEL_TRACES_EXPORTER`, `OTEL_METRICS_EXPORTER` | `otlp` (default) or `none` |
| `OTEL_LOGS_EXPORTER` | `none` (default), or `otlp` to send the log lines too |
| `OTEL_SERVICE_NAME`, `OTEL_RESOURCE_ATTRIBUTES` | The service name (default `kerpeten`) and labels of your own |
| `OTEL_SDK_DISABLED` | `true` turns everything off |
| `KERPETEN_TELEMETRY_CAPTURE` | The content to send too, see below |

Endpoint, headers and timeout can also be set for one signal, as in `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, which is then the whole address, path included. Kerpeten speaks OTLP over HTTP with protobuf, not gRPC. A wrong setting stops the review before it starts. A collector that is down does not: the review ends as it would without it, at most 5 seconds later and with a warning in the log.

## Content stays with you

By default no prompt, answer, code, file path, tool input or output, finding text or error message is sent. The names of the repository and the models, the number of the pull request and the head commit are. `KERPETEN_TELEMETRY_CAPTURE` opens content one group at a time, with commas between them:

| Group | Sends |
| --- | --- |
| `prompts` | The messages to the models and their answers. They hold the diff, paths, tool results, findings and the prompts of your [extra reviews](/docs/extra-reviews/) |
| `tools` | The input and output of every tool call. The models write their findings with a tool, so these are in it |
| `findings` | Title, body and fix of each finding |
| `paths` | The files and lines of findings and parts |

A text over 16,384 characters is cut, and `kerpeten.truncated.<attribute>` holds its whole length. API keys, tokens and the credentials in the headers of the collector are replaced with `[token]`.

## Metrics

| Metric | What it measures |
| --- | --- |
| `gen_ai.client.inference.duration` | How long a model call took |
| `gen_ai.client.inference.operation.input_tokens` | Input tokens of a model call |
| `gen_ai.client.inference.operation.output_tokens` | Output tokens of a model call |
| `gen_ai.client.inference.usage.cache_read.input_tokens` | Input tokens read from the prompt cache |
| `gen_ai.client.inference.usage.cache_write.input_tokens` | Input tokens written to the prompt cache |
| `kerpeten.tool.duration` | How long a tool call took |
| `kerpeten.review.duration` | How long the review took, with its outcome |
| `kerpeten.review.findings` | Findings by priority, category and action |

Those of the model calls and the tools say which agent made the call, such as `reviewer` or `judge`. Each run is a process of its own, so they are sent with delta temporality. Prometheus expects cumulative metrics: put a collector with the `deltatocumulative` processor in front of it. `OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=cumulative` changes what Kerpeten sends, but every run then starts again from zero.
