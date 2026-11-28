# What needs your approval

These rules apply to changes that the assistant wants to make. It asks first when:

- the device is one that you marked to ask first;
- it would unlock a lock;
- it would open a cover, even partly, unless the cover reports that it is a blind, shade, curtain, shutter or awning;
- it would open a cover, or turn a switch on or off, and the device's name or Home Assistant ID suggests a door, gate or garage;
- it would heat a boiler above 60 °C, or a thermostat above 25 °C.

A request expires after 10 minutes. A newer request for the same device replaces the older one.

The buttons in the app act at once. The rules are in [shared/devices.ts](../shared/devices.ts).
