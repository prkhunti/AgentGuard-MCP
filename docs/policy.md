# Policy Reference

AgentGuard policies are stored in `agentguard.yaml`.

## Profiles

- `strict`: deny filesystem paths outside the allow list and require approval for unknown shell and network actions.
- `balanced`: require approval for filesystem paths outside the allow list and keep the same secret-path deny rules.

## Filesystem

```yaml
filesystem:
  default: deny
  allow:
    - ./apps
    - ./packages
  deny:
    - .env
    - ~/.ssh
    - "*.pem"
```

`deny` rules win before `allow` rules. Built-in secret path detection also blocks common credential and browser profile targets.

## Shell

```yaml
shell:
  default: require_approval
  allow:
    - npm test
  require_approval:
    - git push
  deny:
    - rm -rf
    - curl * | sh
```

Command patterns match exact commands, command prefixes, and `*` wildcards.

## Network

```yaml
network:
  default: require_approval
  allow_domains:
    - github.com
  deny_domains:
    - 169.254.169.254
```

Domain rules match exact domains and subdomains.

## MCP

```yaml
mcp:
  deny_unpinned_packages: true
  flag_browser_automation: true
  flag_broad_filesystem: true
  allow_servers: []
  deny_servers: []
```

The MCP scanner flags unpinned `npx`, `uvx`, `pipx`, and `bunx` launches, broad filesystem server arguments, browser automation packages, shell-backed server entries, and credential-like environment values.
