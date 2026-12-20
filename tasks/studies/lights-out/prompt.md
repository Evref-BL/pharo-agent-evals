The running Pharo image holds Lights Out, a small game that `LightsOutGame open` opens. Each tile is a light bulb, off at the start. Clicking a tile toggles it and its neighbours. The player wins by switching every light on in as few clicks as possible.

There is a bug: one light, at a corner, can never be switched on. Each time the game starts, the bug is at another corner.

1. Find out why that light cannot be switched on.
2. Fix the bug: find the method responsible for it and delete it.

To help you, a right-click on a tile opens an inspector on that tile.

This is a graphical application: a breakpoint in the display system, such as in `Morph`, can freeze the image.

When you are done, describe the bug in a few sentences.
