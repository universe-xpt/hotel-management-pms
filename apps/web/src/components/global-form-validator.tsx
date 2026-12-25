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

    // Ensure all existing forms have noValidate enabled cleanly without waiting for interaction
    const markForms = () => {
      document.querySelectorAll('form').forEach((f) => {
        if (!f.hasAttribute('data-skip-validation')) {
          f.noValidate = true;
        }
      });
    };
    markForms();
    const observer = new MutationObserver(markForms);
    observer.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onBlurOrChange, true);
    document.addEventListener('blur', onBlurOrChange, true);
    document.addEventListener('pms:field-change', onPickerChange, true);
    document.addEventListener('submit', onSubmit, true);

    return () => {
      observer.disconnect();
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onBlurOrChange, true);
      document.removeEventListener('blur', onBlurOrChange, true);
      document.removeEventListener('pms:field-change', onPickerChange, true);
      document.removeEventListener('submit', onSubmit, true);
    };
  }, []);

  return null;
}
