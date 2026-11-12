const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {resolve} = require("node:path");
const {test} = require("node:test");
const vm = require("node:vm");

const html = readFileSync(resolve(__dirname,"../index.html"),"utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
const source = scripts.at(-1)[1];
const startup = source.lastIndexOf("\ncheckDayRollover();");
assert.ok(startup > 0);
new vm.Script(source);

function app(storage=new Map()){
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key,value) => storage.set(key,value)
  };
  return vm.runInNewContext(source.slice(0,startup) + `
    ({berlinDay,rollOverPastDays,checkDayRollover,
      showDay(date){displayedToday=selectedDate=date},
      selected(){return selectedDate}})
  `,{localStorage});
}

function task(id,text,extra={}){
  return {id,text,section:"arbeit",done:false,recurring:false,...extra};
}

const now = new Date("2026-11-12T11:00:00Z");

test("arbeitet alle vergangenen Tage ab und erhält heutige und künftige Aufgaben",()=>{
  const {rollOverPastDays} = app();
  const state = {
    byDate:{
      "2026-11-07":[task("first","Anrufen"),task("r1","Verfällt",{recurring:true})],
      "2026-11-08":[task("finished","Erledigte Serie",{recurring:true,done:true})],
      "2026-11-10":[task("second","Anrufen",{section:"termin",requestedPosition:3})],
      "2026-11-12":[task("today","Schon heute")],
      "2026-11-13":[task("future","Zukunft")]
    },
    notesByDate:{"2026-11-08":"Tagesnotiz","2026-11-09":"Nur eine Notiz",__fluse_gedanken__:"Bleibt"},
    suppressedByDate:{"2026-11-07":["workrec_mails"],"2026-11-13":["workrec_mails"]}
  };
  assert.equal(rollOverPastDays(state,"2026-11-12",now),true);
  assert.deepEqual(Object.keys(state.byDate),["2026-11-12","2026-11-13"]);
  assert.deepEqual(state.byDate["2026-11-12"].map(item=>item.id),["today","first","second"]);
  assert.equal(state.byDate["2026-11-12"][2].requestedPosition,3);
  assert.equal(state.byDate["2026-11-12"][2].section,"termin");
  assert.deepEqual(JSON.parse(JSON.stringify(state.archive.map(entry=>[entry.date,entry.tasks,entry.note]))),[
    ["2026-11-08",["Erledigte Serie"],"Tagesnotiz"],
    ["2026-11-09",[],"Nur eine Notiz"]
  ]);
  assert.deepEqual(state.notesByDate,{__fluse_gedanken__:"Bleibt"});
  assert.deepEqual(Object.keys(state.suppressedByDate),["2026-11-13"]);
  const saved = JSON.stringify(state);
  assert.equal(rollOverPastDays(state,"2026-11-12",now),false);
  assert.equal(JSON.stringify(state),saved);
});

test("übernimmt eine vorhandene Kennung nur einmal und ergänzt alte Archive nach Anzahl",()=>{
  const {rollOverPastDays} = app();
  const past = "2026-11-11";
  const today = "2026-11-12";
  const state = {
    byDate:{
      "2026-11-10":[task("carry","Noch älter"),task("b","Früher noch offen")],
      [past]:[task("carry","Alter Text"),task("a","Gleich",{done:true}),task("b","Gleich",{done:true})],
      [today]:[task("carry","Aktueller Text")]
    },
    archive:[{date:past,tasks:["Gleich"],note:"Ältere Notiz"}]
  };
  rollOverPastDays(state,today,now);
  assert.equal(state.byDate[today].length,1);
  assert.equal(state.byDate[today][0].text,"Aktueller Text");
  assert.deepEqual(state.archive[0].tasks,["Gleich","Gleich"]);
  assert.equal(state.archive[0].note,"Ältere Notiz");
  state.byDate[past] = [task("b","Gleich",{done:true}),task("c","Gleich",{done:true})];
  rollOverPastDays(state,today,now);
  assert.deepEqual(Array.from(state.archive[0].taskIds),["a","b","c"]);
});

test("Berliner Mitternacht gilt im Sommer und Winter",()=>{
  const {berlinDay} = app();
  for(const [before,after,oldDay,newDay] of [
    ["2026-03-28T22:59:59Z","2026-03-28T23:00:00Z","2026-03-28","2026-03-29"],
    ["2026-03-29T21:59:59Z","2026-03-29T22:00:00Z","2026-03-29","2026-03-30"],
    ["2026-10-24T21:59:59Z","2026-10-24T22:00:00Z","2026-10-24","2026-10-25"],
    ["2026-10-25T22:59:59Z","2026-10-25T23:00:00Z","2026-10-25","2026-10-26"]
  ]){
    assert.equal(berlinDay(new Date(before)),oldDay);
    assert.equal(berlinDay(new Date(after)),newDay);
  }
});

test("eine übertragene Aufgabe wird beim Abschluss unter dem Erledigungstag archiviert",()=>{
  const {rollOverPastDays} = app();
  const state = {byDate:{"2026-11-11":[task("carry","Einmalig")]}};
  rollOverPastDays(state,"2026-11-12",now);
  assert.equal(state.archive.length,0);
  const carried = state.byDate["2026-11-12"][0];
  assert.equal(carried.id,"carry");
  carried.done = true;
  rollOverPastDays(state,"2026-11-13",new Date("2026-11-12T23:00:00Z"));
  assert.equal(state.archive[0].date,"2026-11-12");
  assert.equal(state.archive[0].taskIds[0],"carry");
  assert.equal(Object.keys(state.byDate).length,0);
});

test("zwei Tabs und Neustart verarbeiten den gespeicherten Tag nur einmal",()=>{
  const key = "daniela_tagesblatt_v4_2";
  const yesterday = "2026-11-11";
  const today = "2026-11-12";
  const storage = new Map([[key,JSON.stringify({byDate:{[yesterday]:[
    task("completed","Fertig",{done:true}),task("pending","Offen")
  ]}})]]);
  const first = app(storage);
  const second = app(storage);
  first.showDay(yesterday);
  second.showDay(yesterday);
  first.checkDayRollover(now);
  assert.equal(first.selected(),today);
  const saved = storage.get(key);
  second.checkDayRollover(now);
  assert.equal(second.selected(),today);
  app(storage).checkDayRollover(now);
  assert.equal(storage.get(key),saved);
  const result = JSON.parse(saved);
  assert.equal(result.archive[0].tasks.length,1);
  assert.equal(result.byDate[today].filter(item=>item.id==="pending").length,1);
});
