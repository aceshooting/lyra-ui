import { css } from 'lit';

const mediumTierDeclarations = css`
  --_lr-form-control-tier-height: var(--lr-form-control-height-m, var(--lr-theme-form-control-height-m, var(--lr-size-2-25rem)));
  --lr-form-control-height: var(--_lr-form-control-tier-height);
  --lr-form-control-font-size: var(--lr-theme-form-control-font-size, var(--lr-font-size-m));
  --lr-form-control-padding-inline: var(--lr-space-m);
  --lr-form-control-padding-block: min(var(--lr-space-xs), var(--_lr-form-control-padding-block-limit));
  --lr-form-control-gap: var(--lr-space-2xs);
  --lr-form-control-radius: var(--lr-theme-form-control-radius, var(--lr-radius));
`;

/**
 * The explicit size tiers for a host that carries its own unconditional `m` defaults: each tier
 * reads its theme-chained height into one private input, assigns all six knobs (no value leaks
 * from a differently-sized ancestor), and floors the tappable height at the coarse-pointer target
 * minimum. The plain `m` value is not restated here (it equals the default, and a component's own
 * `:host` override of the default tier must keep applying to it), while the `medium` alias stays
 * explicit.
 */
export const sizeTiersWithDefault = css`
  :host([size='2xs']) {
    --_lr-form-control-tier-height: var(--lr-form-control-height-2xs, var(--lr-theme-form-control-height-2xs, var(--lr-size-1-25rem)));
    --lr-form-control-height: var(--_lr-form-control-tier-height);
    --lr-form-control-font-size: var(--lr-font-size-2xs);
    --lr-form-control-padding-inline: var(--lr-space-2xs);
    --lr-form-control-padding-block: 0px;
    --lr-form-control-gap: var(--lr-space-2xs);
    --lr-form-control-radius: var(--lr-theme-form-control-radius, var(--lr-radius-xs));
  }
  :host([size='xs']) {
    --_lr-form-control-tier-height: var(--lr-form-control-height-xs, var(--lr-theme-form-control-height-xs, var(--lr-size-1-5rem)));
    --lr-form-control-height: var(--_lr-form-control-tier-height);
    --lr-form-control-font-size: var(--lr-font-size-xs);
    --lr-form-control-padding-inline: var(--lr-space-xs);
    --lr-form-control-padding-block: 0px;
    --lr-form-control-gap: var(--lr-space-2xs);
    --lr-form-control-radius: var(--lr-theme-form-control-radius, var(--lr-radius-xs));
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-form-control-tier-height: var(--lr-form-control-height-s, var(--lr-theme-form-control-height-s, var(--lr-size-2rem)));
    --lr-form-control-height: var(--_lr-form-control-tier-height);
    --lr-form-control-font-size: var(--lr-font-size-sm);
    --lr-form-control-padding-inline: var(--lr-space-s);
    --lr-form-control-padding-block: min(var(--lr-space-2xs), var(--_lr-form-control-padding-block-limit));
    --lr-form-control-gap: var(--lr-space-2xs);
    --lr-form-control-radius: var(--lr-theme-form-control-radius, var(--lr-radius));
  }
  :host([size='medium']) {
    ${mediumTierDeclarations}
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-form-control-tier-height: var(--lr-form-control-height-l, var(--lr-theme-form-control-height-l, var(--lr-size-2-5rem)));
    --lr-form-control-height: var(--_lr-form-control-tier-height);
    --lr-form-control-font-size: var(--lr-font-size-lg);
    --lr-form-control-padding-inline: var(--lr-space-l);
    --lr-form-control-padding-block: min(var(--lr-space-s), var(--_lr-form-control-padding-block-limit));
    --lr-form-control-gap: var(--lr-space-2xs);
    --lr-form-control-radius: var(--lr-theme-form-control-radius, var(--lr-radius));
  }
  :host([size='xl']) {
    --_lr-form-control-tier-height: var(--lr-form-control-height-xl, var(--lr-theme-form-control-height-xl, var(--lr-size-3-5rem)));
    --lr-form-control-height: var(--_lr-form-control-tier-height);
    --lr-form-control-font-size: var(--lr-font-size-xl);
    --lr-form-control-padding-inline: var(--lr-space-l);
    --lr-form-control-padding-block: min(var(--lr-space-s), var(--_lr-form-control-padding-block-limit));
    --lr-form-control-gap: var(--lr-space-2xs);
    --lr-form-control-radius: var(--lr-theme-form-control-radius, var(--lr-radius));
  }
  @media (hover: none), (pointer: coarse) {
    :host([size='2xs']),
    :host([size='xs']),
    :host([size='s']),
    :host([size='small']),
    :host([size='medium']),
    :host([size='l']),
    :host([size='large']),
    :host([size='xl']) {
      --lr-form-control-height: max(var(--_lr-form-control-tier-height), var(--_lr-touch-target-min, 2.75rem));
    }
  }
`;

/**
 * The full explicit tier set, for a host whose unset `size` inherits its context
 * (`contextualSizes`) and therefore also needs the plain `m` tier spelled out alongside
 * {@link sizeTiersWithDefault}.
 */
export const sizeTiers = css`
  ${sizeTiersWithDefault}
  :host([size='m']) {
    ${mediumTierDeclarations}
  }
  @media (hover: none), (pointer: coarse) {
    :host([size='m']) {
      --lr-form-control-height: max(var(--_lr-form-control-tier-height), var(--_lr-touch-target-min, 2.75rem));
    }
  }
`;
