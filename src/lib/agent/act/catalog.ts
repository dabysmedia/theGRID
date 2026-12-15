/** Short command card. Models should fetch this once, then call POST /api/agent/act. */
export function agentActCatalog(): string {
  return `theGRID agent commands
POST /api/agent/act
Authorization: Bearer <personal agent key>
Content-Type: application/json

One call can read or write. A personal key selects its own profile automatically:
{"op":"day"}
{"ops":[{"op":"food.search","q":"oikos","n":3},{"op":"log.add","date":"today","slot":"morning","name":"Oikos","kcal":90,"p":15,"c":6,"f":0}]}
{"op":"log.add","slot":"afternoon","food_id":"68721802","serving_id":"56235595","servings":1}

Also accepted: ["food.search","oikos"] and ["log.del","<id>"].
For the legacy server token, user is a profile name or id. Omit it when the instance has one profile or a default profile is configured.
The response always echoes user.id and user.name. userDefaulted:true means the name was chosen for you — confirm it before writing.
HTTP 200 means the batch ran. Check results[].ok. Earlier ops are saved even if a later op fails. Ops run in order.
Dates: YYYY-MM-DD, today, or yesterday. Times: HH:MM in the profile timezone, or an ISO timestamp.
Food slots: morning, afternoon, evening. breakfast/lunch/dinner/snack also work. Omitted slot uses the current part of the day.
Units: serving, g, oz, piece. Macros are kcal, p, c, f. Portion is amt + unit.
Steps and cardio use the 5am tracking day. Every other date is a calendar day.
Synced Google Health rows can be deleted; the next sync may recreate steps and sleep. Cardio sync rows are tombstoned.
Personal keys can read and save tracking data. The .del commands listed here require the legacy server token.
GET /api/agent/json/<window> or /api/agent/text/<window> with a personal key reads its own profile. Use op day before an edit for a smaller response.

Read
- help
- users — connected profile for a personal key, all profiles for the legacy server token
- day — one day: foods, water, weight, steps, sleep, runs, cardio, workouts, habits, alcohol, bowel, journal, recovery, peptides. date defaults to today
- food.search — q (2+ chars) or barcode. n defaults to 6, max 12. No profile required. FatSecret matches come first (src:"fatsecret", with food_id and serving_id). Other results: copy kcal/p/c/f into log.add or foods.add
- log.list — foods on a date
- foods.list — saved custom foods. optional q, n (default 25, max 50)
- recipes.list — saved recipes. optional q
- habits.list
- workout.list — date, or the latest n (default 5)

Food log
- log.add — date, slot, and one of: food_id+serving_id (FatSecret), foodId (saved food), recipeId, or name+kcal. Optional p, c, f, amt, unit, servings (multiplier). items:[...] logs many rows. Returns ids and the saved rows
- log.update — id plus any fields to change. On a FatSecret row, servings or amt+unit re-asks FatSecret; a new name, kcal, p, c or f makes it a custom food
- log.move — id (or ids) and date and/or slot
- log.del — id or ids
- foods.add — saved food. food_id+serving_id (FatSecret, optional servings), or name, kcal. Optional p, c, f, tags (breakfast|lunch|dinner|snack, default snack), category (shake|bar|snack|meal|restaurant|ingredient|drink|other), amt, unit, grams
- foods.update — id plus fields
- foods.del — id. Hides that name from suggestions
- recipes.add — name, items:[{name,kcal,p,c,f,amt,unit}] or items:[{food_id,serving_id,servings}]. Optional tags
- recipes.update — id plus fields. items replaces the ingredient list
- recipes.del — id
- recipes.log — id, date, slot, servings. Writes one food row for the whole recipe; a recipe with FatSecret ingredients is logged one row per ingredient

FatSecret foods (Carlos's rule)
- When food.search has a FatSecret result that matches what Carlos ate, log that one: pass its food_id and serving_id, plus servings (how many of the listed serving, default 1) or amt with unit g or oz. The server fills in FatSecret's name and numbers and keeps them current; numbers sent with the ids are only used if FatSecret can't answer.
- Log a custom food (name + kcal) only when nothing matches, or when Carlos gives his own number: his number wins. To switch a logged FatSecret row to his number, log.update it with kcal.
- Never copy a FatSecret result's name or numbers into log.add, foods.add or recipes.add without its ids. FatSecret allows storing only the ids.
- Wherever you show FatSecret data (results, rows with src:"fatsecret"), show "Powered by fatsecret Platform API" linking to https://platform.fatsecret.com. Responses with FatSecret data carry it as attribution.
- food_id/serving_id are FatSecret ids. foodId is a saved food in this profile's library.

Daily logs
- water.add — oz (max 128). water.del — id
- weight.set — lbs. weight.del — id
- steps.set — count (manual row; synced steps are left in place and both are returned)
- steps.del — id
- sleep.set — bedtime and wake as HH:MM or ISO. date is the wake day. Optional score 0–100, notes. Replaces the row for that day
- sleep.del — id
- run.add — miles, minutes. Optional where (outdoor|indoor), notes. run.move — id, date. run.del — id
- cardio.add — activity (cycling|running|stair_stepper|elliptical|rowing|swimming|hiit|cardio), minutes, optional notes. cardio.del — id
- alcohol.add — drink, qty. units defaults to qty. alcohol.del — id
- bowel.add — bristol 0–7 (0 = none). Optional time, notes. bowel.del — id
- journal.add — text (max 600), optional mood 1–5. journal.update — id plus text and/or mood. journal.del — id
- habits.add — name. habits.done — id or name, optional date, on:false to clear (default marks done; repeating is safe). habits.del — id
- recovery.set — any of pain, energy, mood, soreness, stress, mobility, sleep as integers 1–10. Optional notes
- peptide.add — doseMg, site (abd|leg|glute). Optional compound (default retatrutide), notes, sideEffects. peptide.del — id. Profile must have protocol tracking on

Workouts
- workout.add — name, exercises:[{name, machine?, sets:[[lb,reps]|{lb,reps,type,done}]}]. Sets are completed working sets unless type (warmup|dropset|failure) or done:false. Optional date, minutes, bw, notes, status (completed default, or active). Starting an active workout closes the previous active one
- workout.update — id plus any of those fields. exercises replaces the whole session
- workout.move — id, date
- workout.del — id

Aliases: meal.add=log.add, foods.search=food.search, foods.save=foods.add, recipe.log=recipes.log, habit.done=habits.done, weight.add=weight.set.
`
}
