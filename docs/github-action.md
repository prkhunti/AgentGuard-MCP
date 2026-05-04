# GitHub Action

The repository includes `action.yml` so the scanner can be used as a PR check.

```yaml
name: AgentGuard

on:
  pull_request:

jobs:
  agentguard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: prkhunti/agentguard-action@v1
        with:
          policy: agentguard.yaml
          fail-on: high
```

The action fails when `agentguard scan` finds a finding at or above the configured severity.

Supported severities are `critical`, `high`, `medium`, `low`, and `info`.
