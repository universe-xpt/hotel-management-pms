'use client';

import { useEffect } from 'react';
import { validateFormField } from '@/lib/validation';

type FieldElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const DEPENDENT_FIELDS: Record<string, string[]> = {
  checkIn: ['checkOut', 'checkOutTime'],
  checkOut: ['checkOutTime'],
  checkInTime: ['checkOutTime'],
  rateMode: ['checkOut', 'checkOutTime', 'overrideReason'],
  startTime: ['endTime'],
  method: ['amount', 'panNumber'],
  amount: ['panNumber'],
  newPassword: ['confirmPassword'],
  password: ['confirmPassword'],
  unitRateOverride: ['overrideReason'],
  hourlyRateOverride: ['overrideReason'],
  priceOverride: ['overrideReason'],
};

function isFieldElement(node: EventTarget | null | undefined): node is FieldElement {
  return (
    node instanceof HTMLInputElement ||
    node instanceof HTMLTextAreaElement ||
    node instanceof HTMLSelectElement
  );
}

function getVisualAnchor(el: FieldElement): { anchor: HTMLElement; trigger: HTMLElement } {
  const pickerWrapper = el.closest<HTMLElement>('[data-pms-field-wrapper="true"]');
  if (pickerWrapper) {
    const trigger = pickerWrapper.querySelector<HTMLElement>('[data-pms-picker-trigger="true"]') || pickerWrapper;
    return { anchor: pickerWrapper, trigger };
  }

  const inputGroup = el.closest<HTMLElement>('[data-pms-input-group="true"]');
  if (inputGroup) {
    return { anchor: inputGroup, trigger: inputGroup };
  }

  // If an input sits inside a small `.relative` wrapper (e.g. password toggle eye button),
  // insert the error message OUTSIDE `.relative` so centered right-aligned icons stay centered.
  const parent = el.parentElement;
  if (
    parent &&
    parent.tagName !== 'LABEL' &&
    parent.tagName !== 'FORM' &&
    parent.classList.contains('relative') &&
    parent.querySelectorAll('input, textarea, select').length === 1
  ) {
    return { anchor: parent, trigger: el };
  }

  // If input is inside a tight horizontal flex-row wrapper (e.g., currency prefix + input),
  // anchor outside that horizontal row when it only holds a single field.
  if (parent && parent.tagName !== 'LABEL' && parent.tagName !== 'FORM') {
    const cs = window.getComputedStyle(parent);
    if (
      cs.display === 'flex' &&
      cs.flexDirection === 'row' &&
      parent.querySelectorAll('input, textarea, select').length === 1 &&
      parent.parentElement &&
      parent.parentElement.tagName !== 'FORM'
    ) {
      return { anchor: parent, trigger: el };
    }
  }

  return { anchor: el, trigger: el };
}

function getFieldKey(el: FieldElement): string {
  const name = el.getAttribute('name') || el.id || '';
  if (name) return name;
  let assigned = el.getAttribute('data-pms-fid');
  if (!assigned) {
    assigned = `f_${Math.random().toString(36).slice(2, 9)}`;
    el.setAttribute('data-pms-fid', assigned);
  }
  return assigned;
}

function findErrorElement(anchor: HTMLElement, key: string): HTMLElement | null {
  const next = anchor.nextElementSibling;
  if (next instanceof HTMLElement && next.dataset.pmsErrorFor === key) {
    return next;
  }
  const parentMatch = anchor.parentElement?.querySelector<HTMLElement>(
    `:scope > [data-pms-error-for="${CSS.escape(key)}"]`,
  );
  return parentMatch ?? null;
}

function renderFieldError(el: FieldElement, message: string | null) {
  // React components that explicitly manage their own inline <FieldError /> set data-error-managed
  if (el.hasAttribute('data-error-managed') || el.closest('[data-error-managed="true"]')) {
    return;
  }

  const { anchor, trigger } = getVisualAnchor(el);
  const key = getFieldKey(el);
  const existing = findErrorElement(anchor, key);

  if (!message) {
    trigger.removeAttribute('aria-invalid');
    trigger.removeAttribute('data-invalid');
    anchor.removeAttribute('data-invalid');
    el.removeAttribute('aria-invalid');
    if (existing) existing.remove();
    return;
  }

  trigger.setAttribute('aria-invalid', 'true');
  trigger.setAttribute('data-invalid', 'true');
  anchor.setAttribute('data-invalid', 'true');
  el.setAttribute('aria-invalid', 'true');

  if (existing) {
    if (existing.textContent !== message) existing.textContent = message;
    return;
  }

  const p = document.createElement('p');
  p.setAttribute('role', 'alert');
  p.setAttribute('data-pms-error', 'true');
  p.setAttribute('data-pms-error-for', key);
  p.textContent = message;
  anchor.insertAdjacentElement('afterend', p);
}

export function GlobalFormValidator() {
  useEffect(() => {
    const touched = new WeakSet<HTMLElement>();

    const validateOne = (el: FieldElement, forceShowRequired: boolean): string | null => {
      const form = el.form;
      const err = validateFormField(el, form);
      const isEmpty = !(el instanceof HTMLInputElement && el.type === 'checkbox') && el.value.trim() === '';

      // Avoid yelling "is required" on initial focus/typing unless blurred, submitted, or previously errored
      const key = getFieldKey(el);
      const { anchor } = getVisualAnchor(el);
      const hadError = Boolean(findErrorElement(anchor, key));

      if (err && isEmpty && !forceShowRequired && !touched.has(el) && !hadError) {
        return null;
      }

      renderFieldError(el, err);
      return err;
    };

    const revalidateDependents = (source: FieldElement) => {
      const form = source.form;
      const name = source.getAttribute('name');
      if (!form || !name) return;
      const dependents = DEPENDENT_FIELDS[name];
      if (!dependents) return;

      for (const depName of dependents) {
        const depNode = form.elements.namedItem(depName);
        if (!depNode) continue;
        const targets =
          depNode instanceof RadioNodeList
            ? Array.from(depNode).filter(isFieldElement)
            : isFieldElement(depNode)
              ? [depNode]
              : [];
        for (const t of targets) {
          const key = getFieldKey(t);
          const { anchor } = getVisualAnchor(t);
          if (t.value.trim() !== '' || findErrorElement(anchor, key) || touched.has(t)) {
            validateOne(t, touched.has(t));
          }
        }
      }
    };

    const onInput = (e: Event) => {
      if (!isFieldElement(e.target)) return;
      const el = e.target;
      if (el.form && !el.form.hasAttribute('data-skip-validation')) {
        el.form.noValidate = true;
      }
      validateOne(el, false);
      revalidateDependents(el);
    };

    const onBlurOrChange = (e: Event) => {
      if (!isFieldElement(e.target)) return;
      const el = e.target;
      if (el.form && !el.form.hasAttribute('data-skip-validation')) {
        el.form.noValidate = true;
      }
      touched.add(el);
      validateOne(el, true);
      revalidateDependents(el);
    };

    const onPickerChange = (e: Event) => {
      const detail = (e as CustomEvent<{ target?: HTMLElement | null }>).detail;
      const target = detail?.target ?? null;
      if (!isFieldElement(target)) return;
      touched.add(target);
      validateOne(target, true);
      revalidateDependents(target);
    };

    const onSubmit = (e: SubmitEvent) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.hasAttribute('data-skip-validation')) return;

      form.noValidate = true;

      let firstInvalidTrigger: HTMLElement | null = null;
      let hasError = false;

      const elements = Array.from(form.elements);
      for (const node of elements) {
        if (!isFieldElement(node)) continue;
        touched.add(node);

        if (node.hasAttribute('data-error-managed') || node.closest('[data-error-managed="true"]')) {
          const detail = { invalid: false };
          node.dispatchEvent(new CustomEvent('pms:force-validate', { bubbles: true, detail }));
          if (
            detail.invalid ||
            node.getAttribute('aria-invalid') === 'true' ||
            node.hasAttribute('data-invalid') ||
            node.closest('[data-invalid="true"]') !== null
          ) {
            hasError = true;
            if (!firstInvalidTrigger) {
              firstInvalidTrigger = getVisualAnchor(node).trigger;
            }
          }
          continue;
        }

        const err = validateOne(node, true);
        if (err) {
          hasError = true;
          if (!firstInvalidTrigger) {
            firstInvalidTrigger = getVisualAnchor(node).trigger;
          }
        }
      }

      if (hasError) {
        e.preventDefault();
        e.stopPropagation();
        if (firstInvalidTrigger) {
          firstInvalidTrigger.scrollIntoView({ behavior: 'smooth', block: 'center' });
          firstInvalidTrigger.focus({ preventScroll: true });
        }
      }
    };

    let a11ySeq = 0;
    const trackedModals = new Map<HTMLElement, HTMLElement | null>();

    const getFocusable = (root: HTMLElement): HTMLElement[] =>
      Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((node) => {
        const cs = window.getComputedStyle(node);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && node.offsetParent !== null;
      });

    const getTopmostModalPanel = (): HTMLElement | null => {
      const overlays = Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0')).filter(
        (ov) => {
          if (ov.getAttribute('aria-hidden') === 'true') return false;
          const cs = window.getComputedStyle(ov);
          if (cs.display === 'none' || cs.visibility === 'hidden') return false;
          return ov.querySelectorAll('button, input, textarea, select, a[href]').length > 0;
        },
      );
      const topOverlay = overlays[overlays.length - 1];
      if (!topOverlay) return null;
      return (
        topOverlay.querySelector<HTMLElement>('[role="dialog"]') ||
        (topOverlay.firstElementChild instanceof HTMLElement ? topOverlay.firstElementChild : topOverlay)
      );
    };

    // Global Form Label, Error ARIA-DescribedBy & Modal Dialog Accessibility Enhancer
    const enhanceAccessibility = () => {
      // 1. Form noValidate, aria-required, and unlinked sibling <label htmlFor>
      document.querySelectorAll('form').forEach((f) => {
        if (!f.hasAttribute('data-skip-validation')) {
          f.noValidate = true;
        }
        Array.from(f.elements).forEach((node) => {
          if (!isFieldElement(node) || node.disabled) return;
          const isPickerHidden =
            node instanceof HTMLInputElement &&
            node.type === 'hidden' &&
            node.hasAttribute('data-pms-picker-input');
          if (node instanceof HTMLInputElement && node.type === 'hidden' && !isPickerHidden) return;

          const wrapper = node.closest<HTMLElement>('[data-pms-field-wrapper="true"]');
          const visualTarget: HTMLElement =
            (isPickerHidden
              ? wrapper?.querySelector<HTMLElement>('[data-pms-picker-trigger="true"]')
              : null) || node;

          if (node.required && !visualTarget.hasAttribute('aria-required')) {
            visualTarget.setAttribute('aria-required', 'true');
          }

          if (
            !visualTarget.closest('label') &&
            !visualTarget.hasAttribute('aria-label') &&
            !visualTarget.hasAttribute('aria-labelledby')
          ) {
            const existingId = visualTarget.getAttribute('id');
            const alreadyLinked = existingId
              ? Boolean(f.querySelector(`label[for="${CSS.escape(existingId)}"]`))
              : false;
            if (!alreadyLinked) {
              const searchContainers = [
                visualTarget.parentElement,
                wrapper?.parentElement,
                visualTarget.closest('[data-pms-input-group="true"]')?.parentElement,
              ].filter((c): c is HTMLElement => Boolean(c && c.tagName !== 'FORM'));

              for (const container of searchContainers) {
                const candidateLabels = Array.from(container.children).filter(
                  (c): c is HTMLLabelElement => c instanceof HTMLLabelElement && !c.htmlFor,
                );
                if (candidateLabels.length === 1) {
                  const lbl = candidateLabels[0];
                  const assignedId = existingId || `pms-fld-${++a11ySeq}`;
                  if (!existingId) visualTarget.id = assignedId;
                  lbl.htmlFor = assignedId;
                  break;
                }
              }
            }
          }
        });
      });

      // 2. Connect [data-pms-error] alerts via aria-describedby for screen readers
      document.querySelectorAll<HTMLElement>('[data-pms-error="true"]').forEach((errEl) => {
        if (!errEl.id) errEl.id = `pms-err-${++a11ySeq}`;
        const prev = errEl.previousElementSibling as HTMLElement | null;
        if (!prev) return;
        const target =
          (prev.matches('input:not([type="hidden"]), textarea, select, [data-pms-picker-trigger="true"]')
            ? prev
            : prev.querySelector<HTMLElement>(
                '[data-pms-picker-trigger="true"], input:not([type="hidden"]), textarea, select',
              )) || null;
        if (target) {
          const existing = (target.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
          if (!existing.includes(errEl.id)) {
            target.setAttribute('aria-describedby', [...existing, errEl.id].join(' '));
          }
        }
      });

      // 3. Modal overlays: ensure role="dialog", aria-modal, aria-labelledby, initial focus & restore
      const visiblePanels = new Set<HTMLElement>();
      document.querySelectorAll<HTMLElement>('div.fixed.inset-0').forEach((ov) => {
        if (ov.getAttribute('aria-hidden') === 'true') return;
        const cs = window.getComputedStyle(ov);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        if (ov.querySelectorAll('button, input, textarea, select, a[href]').length === 0) return;

        const panel =
          ov.querySelector<HTMLElement>('[role="dialog"]') ||
          (ov.firstElementChild instanceof HTMLElement ? ov.firstElementChild : ov);
        visiblePanels.add(panel);

        if (!panel.getAttribute('role')) panel.setAttribute('role', 'dialog');
        if (!panel.getAttribute('aria-modal')) panel.setAttribute('aria-modal', 'true');
        if (!panel.hasAttribute('aria-labelledby') && !panel.hasAttribute('aria-label')) {
          const heading = panel.querySelector<HTMLElement>('h1, h2, h3, h4');
          if (heading) {
            if (!heading.id) heading.id = `pms-dlg-title-${++a11ySeq}`;
            panel.setAttribute('aria-labelledby', heading.id);
          }
        }

        if (!trackedModals.has(panel)) {
          const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          trackedModals.set(panel, opener);
          if (!opener || !panel.contains(opener)) {
            const firstField =
              panel.querySelector<HTMLElement>(
                'input:not(:disabled):not([type="hidden"]), textarea:not(:disabled), [data-pms-picker-trigger="true"]:not(:disabled), button:not(:disabled)',
              ) || panel;
            if (!firstField.hasAttribute('tabindex') && firstField === panel) {
              panel.tabIndex = -1;
            }
            requestAnimationFrame(() => firstField.focus({ preventScroll: true }));
          }
        }
      });

      // Restore focus when a tracked modal closes
      for (const [panel, opener] of Array.from(trackedModals.entries())) {
        if (!visiblePanels.has(panel) || !document.body.contains(panel)) {
          trackedModals.delete(panel);
          if (opener && document.body.contains(opener)) {
            requestAnimationFrame(() => opener.focus({ preventScroll: true }));
          }
        }
      }
    };

    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const panel = getTopmostModalPanel();
      if (!panel) return;

      if (e.key === 'Tab') {
        const focusables = getFocusable(panel);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !panel.contains(active)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      } else if (e.key === 'Escape') {
        // Bubble phase: ignore if an inner dropdown/picker already prevented default or is visibly open inside the modal
        if (e.defaultPrevented) return;
        if (panel.querySelector('[data-pms-field-wrapper] [role="listbox"], [data-pms-field-wrapper] [role="dialog"]')) {
          return;
        }
        const closeBtn = Array.from(panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).find(
          (btn) => {
            const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
            const txt = (btn.textContent || '').trim();
            return (
              aria.includes('close') ||
              txt === '✕' ||
              txt === '×' ||
              txt === 'Cancel' ||
              txt === 'Close'
            );
          },
        );
        if (closeBtn) {
          e.preventDefault();
          closeBtn.click();
        }
      }
    };

    enhanceAccessibility();
    const observer = new MutationObserver(enhanceAccessibility);
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onBlurOrChange, true);
    document.addEventListener('blur', onBlurOrChange, true);
    document.addEventListener('pms:field-change', onPickerChange, true);
    document.addEventListener('submit', onSubmit, true);
    document.addEventListener('keydown', onGlobalKeyDown, false);

    return () => {
      observer.disconnect();
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onBlurOrChange, true);
      document.removeEventListener('blur', onBlurOrChange, true);
      document.removeEventListener('pms:field-change', onPickerChange, true);
      document.removeEventListener('submit', onSubmit, true);
      document.removeEventListener('keydown', onGlobalKeyDown, false);
    };
  }, []);

  return null;
}
