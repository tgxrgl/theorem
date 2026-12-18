# How problems work

Every problem comes from a **template**: a function that turns a random number into a question, its right answer, and wrong answers. The ranked pool is private, because reading a template tells you how to compute its answer. Three real ones are public in [`src/problems/samples.ts`](../src/problems/samples.ts).

## Wrong answers are real mistakes

Each wrong option is what you get by making one specific mistake: a flipped sign, an off-by-one, a forgotten case. If two mistakes give the same number, a nearby value fills the gap. All six options have the same form, and values that can't be right (a negative count, a "last digit" of 12) are never shown.

## How a match picks its five problems

1. Only topics both players have unlocked count: algebra from the start, number theory at 1200, combinatorics at 1500, probability at 1800.
2. Templates either player saw in their last 3 matches are left out while enough others remain.
3. The targets are the players' average rating −200, −100, 0, +100 and +200. For each target, one of the three closest templates is picked at random.
4. The five are played from easiest to hardest. Harder ones get more time, from 60 to 180 seconds.

## Problems have ratings too

Each attempt counts as a game between you and the problem. A right answer is your win; a wrong answer, a skip or running out of time is the problem's. This only moves the problem's rating. Yours depends only on the match result.

## Guessing doesn't pay

A right answer scores +5 and a wrong one −1, both multiplied by the same speed factor (2 at the start, 1 when time runs out). With six options, a blind guess is worth 0 on average, however fast it is.
