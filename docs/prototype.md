# Prototype: getting your own home in

**Status: proposal.** The app doesn't do this yet. The prototype uses the app's real 3D renderer and styles, but its flat is invented, its heating is simulated in the page, and it saves nothing.

The app can already build a 3D map from a plan that you draw by hand. Two things are missing for a home that you really live in: getting the measurements right without a tape measure for every wall, and seeing radiators, which today are only a thermostat's marker.

## The four additions

### 1. A picture underneath

Start from any picture of the plan: the estate agent's, a scan, or a photo of a sketch. You draw over it. Nothing tries to read it for you, so a poor picture still works.

### 2. The scale, from one wall

Drag a line onto a wall that you know the length of and type that length. The whole plan now has its true size.

![Setting the scale from a 5.40 m wall](prototype/scale.png)

### 3. Exact lengths, wall by wall

Drag out each room, and the 3D home rises beside it. Where you have a better measurement, type it. A wall that two rooms share moves for both, and its doors, windows and radiators go along. A length that would leave no space for the room next to it is refused.

![A half-traced flat, with the living room's four walls labelled](prototype/rooms.png)

### 4. Radiators that hang on walls

A radiator belongs to a wall and to the room that it heats. You can drag it along the walls, but not across a door. In 3D it stands where the real one does.

![Placing radiators on the plan and in 3D](prototype/radiators.png)

Then you use it: set a temperature for the room, and its radiators follow together. They turn red while they heat.

![Heating the living room](prototype/use.png)

## Try it

```bash
npm install
npm run prototype
```

Open `dist/prototype.html` in a browser. It needs no server and no network. The buttons in the dark strip jump to an empty, a half-drawn and a finished home.

## Open questions

- Photos taken at an angle are distorted. Should you be able to straighten one by marking its four corners?
- The prototype only draws rectangular rooms. The app's editor already handles other shapes, so exact lengths need a rule for slanted walls.
- Does each radiator need its own control, or is one temperature for each room enough?

## Where the code is

`prototype/geometry.ts` holds the scale, wall and radiator rules, with tests in `test/prototype.test.ts`. The rest of `prototype/` is the page. Nothing in the app depends on it.
