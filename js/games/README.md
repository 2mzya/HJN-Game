# واجهة الألعاب (Modular Games)

كل لعبة ملف `js/games/<id>.js` يصدّر `export default {...}` ويُسجَّل اسمه في `index.js`. لا تعرف اللعبة شيئاً عن الغرف أو النقاط المركزية أو التصويت أو المخاطرة؛ المحرك (`engine.js`) والواجهة (`room.js`) يتكفلان بها.

```js
export default {
  id, title, icon, desc,
  defaults: { time: 20, ... },            // إعدادات اللعبة الافتراضية
  schema: [ {k,label,type:'number'|'select'|'bool'|'diff',min,max,options:[[val,label]]} ],   // يبني منها واجهة المستضيف
  review: false,                           // true => مرحلة مراجعة يتحكم بها المستضيف قبل احتساب النقاط، وتتطلب mountReview
  makeRound({n, final, diff, gs, uids, onlineUids, used:Set, rng, totalRounds, settings, players})
      -> { id, pub, key, priv, actor, time }
      // pub: بيانات عامة تُعرض للجميع (بلا الإجابة!)  key: الإجابة الصحيحة (للمستضيف فقط)
      // priv: {uid: قيمة خاصة بذلك اللاعب}  actor: uid للاعب صاحب الدور (ألعاب الأدوار)  id: لمنع تكرار العنصر
  mount(el, ctx) -> { update(st), destroy?() }
      // ctx: {uid,isHost,isActor,pub,diff,final,rk,round,gs,settings,priv,submit(v),say(kind,text,extra),draw(stroke),players,code}
      // st : {answered, remaining(ms), room, chat:[{id,uid,kind,text,t,...}], strokes:[{id,c,w,p}], phase}
  mountReview(el, ctx)  // اختياري (review:true). ctx.reject(key,bool) للمستضيف فقط. st: {revealed, rej, room}
  isDone({round,pub,chat,answered,online,gs,now,room}) -> bool   // اختياري: إنهاء مبكر للجولة
  evaluate({round,pub,key,answers,chat,uids,players,gs,settings,P,rej,room})
      -> { results:{uid:{correct:bool, pts:number, ans:string, participated?:bool, rank?}}, reveal:{answerText, ...} }
      // correct: يحدد ربح/خسارة المخاطرة في الجولة النهائية. pts: نقاط الجولة الأساسية.
  renderReveal(el, hist, ctx)  // اختياري. افتراضياً يعرض reveal.answerText وجدول النتائج
}
```

- الإجابات تُكتب مرة واحدة فقط عبر `ctx.submit(v)` في `secrets/<room>/answers/<rk>/<uid> = {v, t:serverTime}` ولا يراها غير صاحبها والمستضيف حتى انتهاء الجولة. `t` هو توقيت الخادم (للسرعة).
- رسائل التفاعل `ctx.say(kind,text)`: kinds لصاحب الدور `q|final|hint`، ولغيره `ans|g`.
- ألعاب الأدوار: صاحب الدور = `actor`. القيم السرية عبر `priv` (تُكتب في `secrets/<room>/private/<rk>/<uid>` ولا يقرؤها غير صاحبها).
- المصفوفات في قاعدة البيانات تتحول إلى كائنات مفاتيحها أرقام؛ استعمل `toArr` من `util.js` عند قراءة `v` إذا كانت مصفوفة.
- اختبار: `node test/gamecheck.mjs <id>`.
