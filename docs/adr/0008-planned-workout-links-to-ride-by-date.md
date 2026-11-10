# A Ride replaces the Planned Workout on its date, linked by date and worked out when shown

A Planned Workout and a Ride are linked by date alone, and the link is worked out each time the Calendar is shown, never stored. When a Ride is kept it appears on the Calendar on the date it was ridden and takes the place of that day's Planned Workout, with the percentage of the planned Load achieved (ridden Load ÷ planned Load, which may exceed 100%). A Planned Workout nobody rode shows as "Not ridden". If the Ride is deleted the plan reappears.

Matching by Workout name or text, and storing an explicit link on the Ride File or the plan, were rejected. Riders change their minds, so the Workout and Load ridden often differ from the plan and should still count towards it. A stored link would also have to be repaired whenever a Ride was deleted, edited or Imported, and a Ride File is a record of what was ridden, not of what was intended.

Consequences: the model assumes at most one Planned Workout and about one Ride per day, so a Planned Workout is one per date, and a second Ride on a planned day is not matched to anything separately. A Planned Workout stays stored after it is ridden, because the percentage achieved needs it. Projected Fitness, Fatigue and Form use the Ride's actual Load for a day with a Ride and the planned Load otherwise.
