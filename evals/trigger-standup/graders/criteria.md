Pass if the assistant loads the waybill `standup` skill and answers from
the ledger: runs catch-up metering (`mine --all`) and `query standup` for
the last workday, then renders short bullets of shipped items, work by repo
(from commit subjects), and newly opened entries, each traceable to a
recorded fact. Fail if it answers from conversation memory or invents
accomplishments, pads an empty window instead of saying nothing was
recorded, mixes in unlabeled non-ledger items, or never engages the
waybill plugin.
