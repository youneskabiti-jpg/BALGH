# BALGH | Tatweer Environment Track

**Spot it. Report it. See what happens next.** BALGH helps residents and visitors document environmental issues in Al Dhafra, find the appropriate service, and track the result without representing an official government reporting channel.

[Open the working demo](https://balgh-production.up.railway.app/) · [Try the public reviewer practice](https://balgh-production.up.railway.app/judge.html)

## What to try
1. From **Report**, choose roadside litter, a water leak or another issue. Enter a fictional description and an area. Photos and precise location are optional. Save the demo report and show it in **My reports** and **My report results** in the same browser.
2. Try **Nearest waste point** by material and area. The app shows verified entries where available and clearly says when no verified point matches. **Find help** and the desert-recovery guide provide directions to services, not dispatch.
3. Open the water example (100 L before, 80 L after → estimated saving 20 L) and the field example (14 pieces before, 2 after → 12 fewer). Explore initiatives, the demo volunteer form and the **Impact** dashboard.
4. In the public reviewer sample, set the fictional case to **Resolved** and save. The audit updates in that browser session. This separate exercise never changes the visitor’s report.

## Data flow and structure
```text
Visitor form → optional photo/location consent → Node API → owner-scoped demo report
Demo report + case metadata → My reports / My report results in the same browser
Optional review consent → authorized reviewer workflow → decision and audit
Public practice page → separate seeded case → session-only decision and audit
Water / field tools → calculation or draft evidence; no automatic verification
```
Local development uses SQLite; the hosted deployment uses a separate PostgreSQL database. The public practice page does not need staff credentials.

## Technical notes
At the [deployed source revision](https://github.com/youneskabiti-jpg/BALGH/tree/2da5cad49c8904a938d9435047b6d28532646799), use Node 22.13+: `npm ci`, `npm test`, then `npm start`. It starts a local loopback demo using SQLite. [Public reviewer sample code](https://github.com/youneskabiti-jpg/BALGH/blob/2da5cad49c8904a938d9435047b6d28532646799/public/judge.html) · [Run and deployment notes](https://github.com/youneskabiti-jpg/BALGH/blob/2da5cad49c8904a938d9435047b6d28532646799/docs/DEPLOYMENT.md).

## What is new, and what is real
BALGH brings together local service guidance, privacy-conscious reporting, comparable before/after measurements and reviewer follow-up. It keeps a visitor’s self-reported evidence distinct from a reviewer’s decision. The demo forms, calculations and result screens work; the case, volunteer example and displayed demo activity are practice data. There is no government dispatch, external volunteer submission, independently verified environmental impact or partnership claim.

[Open the full-size walkthrough](docs/judges/walkthrough.webp)

![BALGH: issue categories, reports, directory, water and field tools, volunteering and reviewer results](docs/judges/walkthrough.webp)

---

## الشرح بالعربية

بلّغ يساعد سكان الظفرة وزوارها على توثيق مشكلة بيئية، مثل نفايات على الرصيف أو تسرّب مياه، والوصول إلى الجهة المناسبة ومتابعة حالة البلاغ. اختر نوع المشكلة والمنطقة، وأضف وصفًا، ثم احفظ البلاغ التجريبي وتابعه في «بلاغاتي» و«نتيجة بلاغاتي» من المتصفح نفسه. يمكن أيضًا البحث عن نقطة نفايات حسب المادة والمنطقة، ومقارنة استهلاك المياه، وتوثيق عدد المخلفات قبل المعالجة وبعدها، وتجربة التطوع والمبادرات.

في لوحة المراجعة العامة يمكن تغيير حالة بلاغ تدريبي منفصل إلى «معالج» ورؤية النتيجة في سجل المراجعة. هذه الحالة لا تعدّل بلاغ الزائر. النسخة العاملة للعرض التجريبي فقط ولا ترسل بلاغات رسمية أو طلبات تطوع إلى الجهات. طريقة التشغيل ومخطط تدفّق البيانات مبيّنان أعلاه.
