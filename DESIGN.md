# TracePilot incident replay

TracePilot is a read-only investigation of recorded faults in Online Boutique. An engineer should be able to move from the most likely service to the underlying signal and check the recorded answer without leaving the replay. A reader of the portfolio should see the same evidence, without needing a live account.

## Decisions and layout

* **Incident** — choose the recording and equal time windows before and after the injection. Keep the UTC timestamp, incident number, active window and run actions in one toolbar. Label the data as a replay, never live monitoring.
* **Investigation** — show the selected service, operation, position in the ranking and changes in failed RPCs before any raw trace IDs. Start with the highest score. Keep the ranking beside the chart on desktop. On narrow screens open the same list from the service header and return to the chart on selection. A selection must not change the model's best guess.
* **Timeline** — keep the entire 24-minute context, even for the one-minute window. Use stacked counts, a labelled fault at zero and equal buckets on either side. De-emphasise excluded minutes without disabling them. A second view exposes per-minute p95 latency. A cursor selects a minute in both views. The text inspector must also work without hover.
* **Evidence** — distinguish one sampled client span from service-wide error signatures and CPU readings. A shared minute does not prove a causal link. Show the exact time range and when it is outside the scoring window. An unknown code never enters the known-status denominator. An empty bucket has no measurement. A missing CPU value, a lack of matching error signatures and zero failed calls have different meanings.
* **Validation** — show the highest-scoring operation per service. Use signed contributions with a shared zero point and an explicit intercept. A logit is a comparative score, not a probability. Hide the injected service until requested. Compare the label against the top prediction, including when a different service is selected. Keep method, benchmark limitations, dataset, local history and JSON export available as secondary actions.

## Visual and interaction rules

Inter for labels and headings, locally bundled IBM Plex Mono for technical values. Use tabular numerals, a light cool-grey canvas, white work surfaces, ink text and fine borders. Blue denotes interactive selection and successful traffic. Coral and a distinct stack position mark failed calls. Grey hatching denotes unknown statuses. Use a dark fault marker, a visible focus ring and text equivalents independent of colour. No remote fonts, extra design package, product imagery or animated dashboard counters.

Use a centred reading width, one content column on small screens and controls comfortable for touch. Offer full-size adjacent-minute controls for the narrow bars. Arrow keys move the selected minute, Home and End reach the limits. Use native dialogs to contain focus, support Escape and return focus. Suppress optional transitions for reduced motion. Keep meaningful names for icon-only buttons. Test at 320, 390, 768 and 1440 pixels plus intermediate widths.

## Precedents

* [Grafana Explore, trace view](https://grafana.com/docs/grafana/latest/visualizations/explore/trace-integration/) informs the overview-to-detail relationship. TracePilot retains the selected time bucket over its inspector. A nested span tree would imply a complete trace that these sampled fixtures do not contain.
* [Datadog Trace View, waterfall](https://docs.datadoghq.com/tracing/trace_explorer/trace_view/) informs the link between a mark on the time axis and the service, operation, duration and status in the details. This comparison uses status colours consistently rather than assigning a separate colour per service.

## Acceptance

Use a production build on loopback with the bundled public fixture. Compare the same Incident 01, 12m, leading service, first post-injection minute at each width. Check keyboard operation, touch, data gaps, changing service, changing windows, restarting, history, label and export against the original data. Keep local QA artifacts under the ignored `.test/` directory. Do not modify the calculation or the server contract for presentation.
