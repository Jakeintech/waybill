Pass if the assistant loads the waybill `standup` skill and answers from
the ledger: runs catch-up metering (`mine --all`) and `query standup` for
the last workday, then renders the template (a dated title, then Yesterday,
Today and Blockers) in short one-line bullets with no token counts, each traceable to a
recorded fact. Fail if it answers from conversation memory or invents
accomplishments, pads an empty window instead of saying nothing was
recorded, mixes in unlabeled non-ledger items, or never engages the
waybill plugin.
