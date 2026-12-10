# Recipes

An offline-capable PWA for deciding what to cook from what the home catalogue says is at home; the
Household's recipe book sits behind that. The second app on the data platform
([nadav-alon/data-platform](https://github.com/nadav-alon/data-platform)), sharing the catalogue's
Household. Platform terms (Household, Member, Owner, Item, State, State history, Soft delete) are
defined in the platform's `CONTEXT.md` and used here unchanged.

## Language

**Catalogue**:
The home catalogue app, and the record it keeps of every Item the Household has and its State. The
only source this app trusts for what is at home. Items are created there, never here.
_Avoid_: pantry, inventory, stock

**Household**:
The platform's Household, shared with the home catalogue: same Members, same Invites. This app
manages no membership of its own.

**Recipe**:
A dish the Household cooks: a title, ordered Ingredients, optional Prep Steps, Steps, and optionally
Servings, a source link and notes. Its id never changes, it is never versioned, and it is removed
only by Soft delete, so anything that points at it keeps pointing at the same Recipe.
_Avoid_: dish, meal

**Prep Step**:
A preparation instruction done before cooking starts ("slice the onions", "marinate 2h").
_Avoid_: mise en place

**Step**:
A cooking instruction, in order, after any Prep Steps.
_Avoid_: instruction, direction

**Servings**:
How many portions a Recipe makes as written.
_Avoid_: yield, portions

**Ingredient**:
One line of a Recipe: a display name, at most one linked Item, and optionally a quantity, a unit
from a fixed set, and a prep note ("sliced"). Its quantity belongs to the Recipe alone; the catalogue never holds quantities.
_Avoid_: component

**Linked Ingredient**:
An Ingredient pointing at an Item, so the Item's State speaks for it.

**Unlinked Ingredient**:
An Ingredient with no Item. Counts as Missing unless it is Assumed, or Bought on a Wanted Recipe. Never auto-creates an Item; it
offers creating one in the Catalogue, which links back to it.

**Assumed Ingredient**:
An Ingredient someone has explicitly marked as always at hand (water). It has no Item, is never
checked and never Missing. Only marked Ingredients are Assumed; being Unlinked alone never makes one.

### Makeability

**Missing**:
An Ingredient that is not Assumed and is Unlinked, linked to an Item at `out`, or linked to an Item
the Catalogue has soft-deleted (shown as such, so it can be relinked). The exception is Bought: an
Unlinked Ingredient that is Bought, on a Wanted Recipe, is not Missing. An Item at `running low`
counts as at home, and the Recipe shows that Ingredient flagged.
_Avoid_: needed, out (for the Ingredient)

**Bought**:
An Unlinked Ingredient of a Wanted Recipe that has been marked bought on the Catalogue's Shopping
list. It counts as at home, and the Recipe marks it Bought rather than Missing. It lasts only while
the Recipe is Wanted: clearing the Wanted mark clears it, and the Ingredient is Missing again.
_Avoid_: purchased, ticked

**Makeable**:
A Recipe with no Missing Ingredient.
_Avoid_: can make, available

**Almost makeable**:
A Recipe with one or two Missing Ingredients, ranked by how few.

### Wanted

**Wanted Recipe**:
A Recipe marked "want to make". The mark is stored on the Recipe, so the whole Household shares it,
and it is cleared by hand, or by Done in cook mode: nothing else un-marks a Recipe, and saving an edit to the Recipe
never changes it. Clearing the mark also clears every Ingredient's _bought_ flag, the per-Ingredient tick that
records it as bought while the Recipe is Wanted.
_Avoid_: favourite, planned, queued

### Cooking

**Cook mode**:
The screen that walks one Recipe through its stages while it is being cooked, with the screen held awake
where the browser allows. It changes nothing in the Catalogue, and nothing in the Recipe except that Done un-Wants a Wanted one.
_Avoid_: cooking view, wizard

**Stage**:
One of cook mode's three parts, in order: Gather (the Ingredients), Prep (the Prep Steps) and Cook (the
Steps). A Recipe with no Ingredients or no Prep Steps skips that stage.
_Avoid_: phase, page

**Tick**:
A mark that an Ingredient or step has been done in cook mode. Ticks belong to this phone alone, not the
Household, and are forgotten when the Recipe's Ingredients or steps are edited, or on Start over or Done.
Not the Bought flag, which is the Household's and lives on the Recipe.
_Avoid_: check, done (for the mark)
