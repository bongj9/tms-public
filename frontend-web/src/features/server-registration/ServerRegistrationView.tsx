import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  createCustomer,
  createServerProduct,
  createSite,
  createSiteContact,
  getComponentList,
  getServerLabelPreview,
  importServerTxtFile,
  previewServerPdfImport,
  previewServerTxtImport,
  uploadFinishedUnitPdf,
} from '../../api';
import { SiteCombobox } from '../../components/SiteCombobox';
import { componentConfigs } from '../../config/componentConfigs';
import type {
  AppUserDto,
  ComponentCategory,
  InventoryBundle,
  ProductDto,
  ProductLabelPreviewDto,
  ProductTxtImportPreviewDto,
} from '../../types/inventory';
import type {
  NotifyHandler,
  RefreshOptions,
  SelectedServerPart,
  ServerPartCandidate,
} from '../../types/uiTypes';
import { formatDateInput } from '../../utils/dateRange';
import { formatPhoneNumberInput } from '../../utils/phoneFormat';
import { createProductNotes } from '../../utils/productNotes';
import { summarizeSavedLabelRange } from '../../utils/productRows';
import {
  componentCategoryLabels,
  findCustomerByName,
} from '../../utils/serverParts';
import { ServerSpecEditor } from './ServerSpecEditor';
import {
  buildSpecLabelPreview,
  buildSpecManufacturerName,
  createDefaultSharedDeliveryForm,
  createEmptyServerSpecDraft,
  isBlankServerSpecDraft,
  type ServerSpecDraft,
  type SharedDeliveryForm,
} from './types';

export function ServerRegistrationView({
  apiBaseUrl,
  bundle,
  currentUser,
  onRefresh,
  onNotify,
}: {
  apiBaseUrl: string;
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onRefresh: (options?: RefreshOptions) => Promise<InventoryBundle>;
  onNotify: NotifyHandler;
}) {
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [isSubmittingServer, setIsSubmittingServer] = useState(false);
  const [labelPreview, setLabelPreview] = useState<ProductLabelPreviewDto | null>(null);
  const [labelPreviewError, setLabelPreviewError] = useState<string | null>(null);
  const [isLoadingLabelPreview, setIsLoadingLabelPreview] = useState(false);
  const [sharedForm, setSharedForm] = useState<SharedDeliveryForm>(() =>
    // 영업담당 기본값은 로그인 사용자가 SALES 일 때만 본인으로 채운다 (ADMIN/ENGINEER 는 비움).
    createDefaultSharedDeliveryForm(currentUser?.role === 'SALES' ? (currentUser.id ?? null) : null),
  );
  const [specDrafts, setSpecDrafts] = useState<ServerSpecDraft[]>(() => [createEmptyServerSpecDraft()]);
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerModalDraft, setCustomerModalDraft] = useState({
    customerName: '',
    customerCode: '',
  });
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<ProductTxtImportPreviewDto | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [isPreviewingImport, setIsPreviewingImport] = useState(false);
  const [isImportingFile, setIsImportingFile] = useState(false);
  type RegistrationMode = 'manual' | 'pdf';
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>('manual');
  type PdfStep = 'idle' | 'analyzing' | 'reviewing' | 'registering' | 'done';
  const [pdfStep, setPdfStep] = useState<PdfStep>('idle');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfWarnings, setPdfWarnings] = useState<string[]>([]);
  const [pdfDoneMessage, setPdfDoneMessage] = useState<string>('');
  type ReviewPart = {
    tempId: string;
    category: ComponentCategory;
    partName: string;
    quantity: number;
    matchedPartId: number | null;
  };
  const [reviewParts, setReviewParts] = useState<ReviewPart[]>([]);
  const [reviewProductName, setReviewProductName] = useState('');
  const [reviewCustomerName, setReviewCustomerName] = useState('');
  const [reviewShipDate, setReviewShipDate] = useState('');
  const [reviewQty, setReviewQty] = useState('1');
  const [reviewAddCat, setReviewAddCat] = useState<ComponentCategory>('cpu');
  const [reviewAddPartId, setReviewAddPartId] = useState<number | ''>('');
  const [reviewAddQty, setReviewAddQty] = useState(1);
  const allPartCandidates = useMemo(
    () =>
      componentConfigs.flatMap(config =>
        getComponentList(bundle, config.key).map<ServerPartCandidate>(item => ({
          partId: item.id,
          categoryKey: config.key,
          categoryLabel: config.label,
          partCode: item.partCode,
          manufacturer: item.manufacturer,
          title: config.renderTitle(item),
        })),
      ),
    [bundle],
  );
  const customerOptions = bundle.customers;
  const salesOwnerOptions = bundle.users.filter(
    user => user.status !== 'INACTIVE' && user.role === 'SALES',
  );
  const qcUserOptions = bundle.users.filter(
    user => user.status !== 'INACTIVE' && user.role === 'PRODUCTION',
  );
  const assembleUserOptions = bundle.users.filter(
    user => user.status !== 'INACTIVE' && user.role === 'PRODUCTION',
  );
  const matchedCustomer = findCustomerByName(customerOptions, sharedForm.customerName);
  const hasMatchedCustomer = Boolean(sharedForm.customerId && matchedCustomer?.id === sharedForm.customerId);
  const customerSuggestions = useMemo(() => {
    const keyword = sharedForm.customerName.trim().toLowerCase();
    if (!keyword) return customerOptions.slice(0, 8);
    return customerOptions
      .filter(customer => customer.customerName.toLowerCase().includes(keyword))
      .slice(0, 8);
  }, [customerOptions, sharedForm.customerName]);
  const totalPreviewQuantity = useMemo(
    () => specDrafts.reduce((sum, spec) => sum + Math.max(1, Number(spec.productQty) || 1), 0),
    [specDrafts],
  );
  const labelStartSequence = useMemo(() => {
    const parsed = Number(sharedForm.labelStartSequence);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
  }, [sharedForm.labelStartSequence]);
  const specLabelPreviews = useMemo(
    () => specDrafts.map((_, index) => buildSpecLabelPreview(labelPreview, specDrafts, index)),
    [labelPreview, specDrafts],
  );
  const activeSpecCount = useMemo(
    () => specDrafts.filter(spec => !isBlankServerSpecDraft(spec)).length,
    [specDrafts],
  );
  const selectedPartCount = useMemo(
    () => specDrafts.reduce((sum, spec) => sum + spec.selectedPartRows.length, 0),
    [specDrafts],
  );
  const labelSummary = useMemo(() => {
    const labels = labelPreview?.labels ?? [];
    if (isLoadingLabelPreview) return '계산 중';
    if (labelPreviewError) return '확인 필요';
    if (labels.length > 1) return `${labels[0]} ~ ${labels[labels.length - 1]}`;
    return labels[0] ?? '생산일 입력 필요';
  }, [isLoadingLabelPreview, labelPreview, labelPreviewError]);
  // 체크리스트는 "전체 등록"의 검증(handleServerSubmit)과 같은 규칙을 쓴다.
  // 빈 사양은 등록 대상이 아니다. 빈 사양이 아닌 것마다 제품명, 부품(완본체는 PDF)이 있어야 한다.
  const activeSpecs = specDrafts.filter(spec => !isBlankServerSpecDraft(spec));
  const specPrefix = (spec: ServerSpecDraft) =>
    specDrafts.length > 1 ? `사양 ${specDrafts.findIndex(item => item.id === spec.id) + 1}: ` : '';
  const specMissingName = activeSpecs.find(spec => !spec.productName.trim());
  const specMissingParts = activeSpecs.find(spec => !spec.isFinishedUnit && spec.selectedPartRows.length === 0);
  const specMissingPdf = activeSpecs.find(spec => (spec.isFinishedUnit || spec.attachPdf) && !spec.finishedUnitPdf);
  const nameTarget = specMissingName ?? specDrafts[0];
  // 완본체 사양에는 부품 검색칸이 없다. 이동할 칸이 없으면 줄을 버튼으로 만들지 않는다.
  const partsTarget = specMissingParts ?? specDrafts.find(spec => !spec.isFinishedUnit);
  const summaryChecks: Array<{ label: string; ready: boolean; hint: string; targetId?: string; isError?: boolean }> = [
    {
      label: '고객사',
      ready: hasMatchedCustomer,
      hint: sharedForm.customerName.trim() ? '등록된 고객사를 선택하세요' : '고객사를 입력하세요',
      targetId: 'reg-customer-name',
    },
    { label: '생산일', ready: Boolean(sharedForm.shipDate), hint: '생산일을 입력하세요', targetId: 'reg-ship-date' },
    {
      label: '제품명',
      ready: activeSpecs.length > 0 && !specMissingName,
      hint: `${specMissingName ? specPrefix(specMissingName) : ''}제품명을 입력하세요`,
      targetId: nameTarget ? `reg-spec-${nameTarget.id}-name` : undefined,
    },
    {
      label: '부품',
      ready: activeSpecs.length > 0 && !specMissingParts,
      hint: `${specMissingParts ? specPrefix(specMissingParts) : ''}부품을 추가하세요`,
      targetId: partsTarget ? `reg-spec-${partsTarget.id}-part-search` : undefined,
    },
    // PDF·라벨은 문제가 있을 때만 줄을 보여 준다. 라벨은 사용자가 넣는 값이 아니라 개수에 넣지 않으려는 것.
    ...(specMissingPdf
      ? [{ label: 'PDF', ready: false, hint: `${specPrefix(specMissingPdf)}PDF 파일을 선택하세요` }]
      : []),
    ...(labelPreviewError ? [{ label: '라벨', ready: false, hint: labelPreviewError, isError: true }] : []),
  ];
  const pendingCheckCount = summaryChecks.filter(item => !item.ready).length;
  const focusField = (id: string) => {
    const field = document.getElementById(id);
    if (!field) return;
    field.scrollIntoView({ behavior: 'smooth', block: 'center' });
    field.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!sharedForm.salesOwnerUserId && currentUser?.role === 'SALES' && currentUser?.id) {
      setSharedForm(current => ({
        ...current,
        salesOwnerUserId: currentUser.id ?? null,
      }));
    }
  }, [currentUser, sharedForm.salesOwnerUserId]);

  useEffect(() => {
    if (!sharedForm.shipDate || totalPreviewQuantity < 1) {
      setLabelPreview(null);
      setLabelPreviewError(null);
      return;
    }

    let isCancelled = false;
    setIsLoadingLabelPreview(true);
    setLabelPreviewError(null);

    getServerLabelPreview(apiBaseUrl, sharedForm.shipDate, totalPreviewQuantity, labelStartSequence)
      .then(preview => {
        if (!isCancelled) {
          setLabelPreview(preview);
        }
      })
      .catch(error => {
        if (!isCancelled) {
          setLabelPreview(null);
          setLabelPreviewError(
            error instanceof Error
              ? `라벨 미리보기를 불러오지 못했습니다: ${error.message}`
              : '라벨 미리보기를 불러오지 못했습니다.',
          );
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoadingLabelPreview(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [apiBaseUrl, labelStartSequence, sharedForm.shipDate, totalPreviewQuantity]);

  const applyImportPreviewToForm = (preview: ProductTxtImportPreviewDto) => {
    const nextSelectedRows: SelectedServerPart[] = preview.parts
      .filter(part => part.matchedPartId)
      .map(part => ({
        partId: part.matchedPartId as number,
        categoryKey: part.category,
        categoryLabel: componentCategoryLabels[part.category],
        title: part.partName,
        quantity: String(Math.max(1, Number(part.quantity) || 1)),
      }));

    setSharedForm(current => ({
      ...current,
      customerId: preview.customerId ?? current.customerId,
      customerName: preview.customerName,
      shipDate: preview.shipDate ?? current.shipDate,
      salesOwnerUserId: preview.salesOwnerUserId ?? current.salesOwnerUserId,
      qcUserId: preview.qcUserId ?? current.qcUserId,
    }));

    setSpecDrafts(current => {
      const nextFirst = {
        ...(current[0] ?? createEmptyServerSpecDraft()),
        productName: preview.productName,
        productQty: String(preview.productQty || 1),
        selectedPartRows: nextSelectedRows.length > 0 ? nextSelectedRows : current[0]?.selectedPartRows ?? [],
      };
      return [nextFirst, ...current.slice(1)];
    });
  };

  const handlePreviewImport = async () => {
    if (!importFile) {
      setImportMessage('TXT 파일을 먼저 선택하세요.');
      onNotify('TXT 파일을 먼저 선택하세요.', 'error');
      return;
    }

    try {
      setIsPreviewingImport(true);
      setImportMessage(null);
      const preview = await previewServerTxtImport(apiBaseUrl, importFile);
      setImportPreview(preview);
      applyImportPreviewToForm(preview);
      const warningMessage =
        preview.warnings.length > 0 ? `주의 ${preview.warnings.length}건` : '미리보기를 불러왔습니다.';
      setImportMessage(warningMessage);
      onNotify('TXT 미리보기를 불러왔습니다.', 'success');
    } catch (error) {
      const message =
        error instanceof Error ? `TXT 미리보기 실패: ${error.message}` : 'TXT 미리보기 중 오류가 발생했습니다.';
      setImportMessage(message);
      onNotify(message, 'error');
    } finally {
      setIsPreviewingImport(false);
    }
  };

  const handleImportFile = async () => {
    if (!importFile) {
      setImportMessage('TXT 파일을 먼저 선택하세요.');
      onNotify('TXT 파일을 먼저 선택하세요.', 'error');
      return;
    }

    try {
      setIsImportingFile(true);
      setImportMessage(null);
      const createdProduct = await importServerTxtFile(apiBaseUrl, importFile);
      const finalLabelRange = summarizeSavedLabelRange(createdProduct);
      setImportPreview(null);
      setImportFile(null);
      setImportMessage(`TXT 등록이 완료되었습니다. 최종 라벨: ${finalLabelRange}`);
      await onRefresh({ silent: true });
      onNotify(`TXT 자동 등록 완료. 최종 라벨: ${finalLabelRange}`, 'success');
    } catch (error) {
      const message =
        error instanceof Error ? `TXT 등록 실패: ${error.message}` : 'TXT 등록 중 오류가 발생했습니다.';
      setImportMessage(message);
      onNotify(message, 'error');
    } finally {
      setIsImportingFile(false);
    }
  };

  const handlePdfAnalyze = async () => {
    if (!pdfFile) { onNotify('PDF 파일을 먼저 선택하세요.', 'error'); return; }
    setPdfStep('analyzing');
    try {
      const preview = await previewServerPdfImport(apiBaseUrl, pdfFile);
      setReviewProductName(preview.productName ?? '');
      setReviewCustomerName(preview.customerName ?? '');
      setReviewShipDate(preview.shipDate ?? formatDateInput(new Date()));
      setReviewQty(String(preview.productQty ?? 1));
      setReviewParts(preview.parts.map((p, i) => ({
        tempId: `p-${i}-${p.partName}`,
        category: p.category,
        partName: p.partName,
        quantity: Math.max(1, Number(p.quantity) || 1),
        matchedPartId: p.matchedPartId ?? null,
      })));
      setPdfWarnings(preview.warnings ?? []);
      setPdfStep('reviewing');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF 분석 중 오류가 발생했습니다.';
      onNotify(msg, 'error');
      setPdfStep('idle');
    }
  };

  const handlePdfRegister = async () => {
    if (bundle.source !== 'live') {
      onNotify('백엔드 연결 후 사용하세요.', 'error'); return;
    }
    const matchedCustomer = findCustomerByName(customerOptions, reviewCustomerName);
    if (!reviewProductName.trim()) { onNotify('제품명을 입력하세요.', 'error'); return; }
    if (!reviewCustomerName.trim()) { onNotify('고객사를 입력하세요.', 'error'); return; }

    const partsWithId = reviewParts.filter(p => p.matchedPartId !== null);
    if (partsWithId.length < reviewParts.length) {
      const unmatched = reviewParts.filter(p => p.matchedPartId === null).map(p => p.partName).join(', ');
      onNotify(`부품 등록 없이 저장합니다 (미매칭: ${unmatched})`, 'info');
    }

    setPdfStep('registering');
    try {
      const labelResp = await getServerLabelPreview(apiBaseUrl, reviewShipDate, Number(reviewQty) || 1);
      const payload = {
        productCode: labelResp.productCode,
        productName: reviewProductName.trim(),
        manufacturerName: 'TERA',
        customerId: matchedCustomer?.id ?? null,
        customerName: reviewCustomerName.trim(),
        shipDate: reviewShipDate || null,
        productQty: Math.max(1, Number(reviewQty) || 1),
        notes: null,
        status: 'PENDING',
        salesOwnerUserId: sharedForm.salesOwnerUserId,
        parts: partsWithId.map(p => ({ partId: p.matchedPartId, requiredQty: p.quantity })),
      };
      const created = await createServerProduct(apiBaseUrl, payload as any);
      const labelRange = summarizeSavedLabelRange(created);
      setPdfDoneMessage(`등록 완료! 라벨: ${labelRange}`);
      setPdfStep('done');
      setPdfFile(null);
      setReviewParts([]);
      await onRefresh({ silent: true });
      onNotify(`PDF 등록 완료 · ${labelRange}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? `등록 실패: ${err.message}` : '등록 중 오류가 발생했습니다.';
      onNotify(msg, 'error');
      setPdfStep('reviewing');
    }
  };

  const reviewCatParts = (bundle.catalogs[reviewAddCat] ?? []);

  const handlePatchSpec = useCallback((specId: string, patch: Partial<ServerSpecDraft>) => {
    setSpecDrafts(current =>
      current.map(spec => (spec.id === specId ? { ...spec, ...patch } : spec)),
    );
  }, []);

  const handleRemoveSpec = useCallback((specId: string) => {
    setSpecDrafts(current => {
      if (current.length <= 1) {
        return current;
      }
      return current.filter(spec => spec.id !== specId);
    });
  }, []);

  const handleAddSpecForm = () => {
    setServerMessage(null);
    setSpecDrafts(current => [...current, createEmptyServerSpecDraft()]);
  };

  const handleServerSubmit = async () => {
    setServerMessage(null);

    if (bundle.source !== 'live') {
      const message =
        '백엔드가 연결되지 않아 현재는 목업 화면입니다. 백엔드를 먼저 실행한 뒤 다시 저장해주세요.';
      setServerMessage(message);
      onNotify(message, 'error');
      return;
    }

    if (!sharedForm.customerName.trim()) {
      const message = '고객사를 입력하세요.';
      setServerMessage(message);
      onNotify(message, 'error');
      return;
    }

    if (!sharedForm.customerId) {
      const message = '등록된 고객사를 선택하세요.';
      setServerMessage(message);
      onNotify(message, 'error');
      return;
    }

    const activeSpecs = specDrafts.filter(spec => !isBlankServerSpecDraft(spec));
    if (activeSpecs.length === 0) {
      const message = '최소 1개 이상의 제품 사양을 입력하세요.';
      setServerMessage(message);
      onNotify(message, 'error');
      return;
    }

    try {
      setIsSubmittingServer(true);

      // 납품지역: 콤보박스에서 기존 사이트를 고르면 siteId 가 이미 채워져 있고,
      // 후보에 없는 값을 직접 입력했으면 siteId == null·siteName 만 있는 신규 후보 상태다.
      // 신규 후보면 여기서 createSite 로 생성해 그 id 를 제품 payload 에 물린다.
      // (대소문자/공백 중복은 백엔드 findByCustomerIdAndSiteNameIgnoreCase 가 기존 사이트로 재사용.)
      let resolvedSiteId = sharedForm.siteId;
      const trimmedSiteName = sharedForm.siteName.trim();
      if (!resolvedSiteId && trimmedSiteName && sharedForm.customerId) {
        const savedSite = await createSite(apiBaseUrl, {
          customerId: sharedForm.customerId,
          siteName: trimmedSiteName,
        });
        resolvedSiteId = savedSite.id ?? null;
        setSharedForm(current => ({
          ...current,
          siteId: resolvedSiteId,
          siteName: savedSite.siteName,
        }));
      }

      const createdProducts: ProductDto[] = [];
      let totalRegisteredQty = 0;

      for (const spec of activeSpecs) {
        const normalizedProductQty = Math.max(1, Number(spec.productQty) || 1);
        if (!spec.productName.trim()) {
          throw new Error(`사양 ${specDrafts.findIndex(item => item.id === spec.id) + 1}의 제품명을 입력하세요.`);
        }
        if (spec.isFinishedUnit) {
          if (!spec.finishedUnitPdf) {
            throw new Error(`사양 ${specDrafts.findIndex(item => item.id === spec.id) + 1}의 완본체 사양서 PDF 를 선택하세요.`);
          }
        } else if (spec.selectedPartRows.length === 0) {
          throw new Error(`사양 ${specDrafts.findIndex(item => item.id === spec.id) + 1}의 부품을 최소 1개 이상 선택하세요.`);
        }
        // 'PDF 첨부' 체크를 켰으면 파일 선택 필수 (완본체와 동일 규칙).
        if (!spec.isFinishedUnit && spec.attachPdf && !spec.finishedUnitPdf) {
          throw new Error(`사양 ${specDrafts.findIndex(item => item.id === spec.id) + 1}의 첨부 PDF 를 선택하세요.`);
        }

        const labelPreviewResp = await getServerLabelPreview(
          apiBaseUrl,
          sharedForm.shipDate,
          normalizedProductQty,
          labelStartSequence ? labelStartSequence + totalRegisteredQty : null,
        );
        const labels = labelPreviewResp.labels ?? [];
        const commonPayloadBase = {
          id: null as unknown as number,
          productName: spec.productName.trim(),
          // 완본체는 부품이 비어있어 BuildSpecManufacturerName 가 'SYSTEM' 폴백을 반환하므로,
          // 그 경우엔 의미가 명확하도록 'COMPLETE'(완본체) 라벨을 강제 부착.
          manufacturerName: spec.isFinishedUnit ? 'COMPLETE' : buildSpecManufacturerName(spec.selectedPartRows),
          customerId: sharedForm.customerId,
          customerName: sharedForm.customerName.trim(),
          // 최종 설치처(end-user) 입력 폼 제거 — 항상 null(매출처와 동일).
          endUserCustomerId: null,
          siteId: resolvedSiteId,
          siteName: trimmedSiteName || null,
          shipDate: sharedForm.shipDate,
          // 납품일 — 비우면 백엔드가 생산일(shipDate)로 자동 설정(fallback).
          deliveryScheduledDate: sharedForm.deliveryScheduledDate.trim() || null,
          maintenancePeriodMonths: Math.max(1, Number(sharedForm.maintenancePeriodMonths) || 0) || null,
          productQty: 1,
          notes: createProductNotes(spec.memo),
          status: spec.status,
          deliveryType: sharedForm.deliveryType,
          salesOwnerUserId: sharedForm.salesOwnerUserId,
          salesOwnerName:
            salesOwnerOptions.find(user => user.id === sharedForm.salesOwnerUserId)?.userName ?? null,
          qcUserId: sharedForm.qcUserId,
          qcUserName: qcUserOptions.find(user => user.id === sharedForm.qcUserId)?.userName ?? null,
          assembleUserId: sharedForm.assembleUserId,
          assembleUserName:
            assembleUserOptions.find(user => user.id === sharedForm.assembleUserId)?.userName ?? null,
          // 완본체는 부품 BOM 자체가 없음. 일반 시스템은 선택한 부품 BOM 적용.
          parts: spec.isFinishedUnit
            ? []
            : spec.selectedPartRows.map(row => ({
                partId: row.partId,
                requiredQty: Math.max(1, Number(row.quantity) || 1),
              })),
          options: [] as never[],
          isFinishedUnit: spec.isFinishedUnit,
          // 직접납품 — true 면 백엔드가 product_code/system_serial_no 를 NULL 처리.
          isDirectDelivery: spec.isDirectDelivery,
        };

        for (let index = 0; index < normalizedProductQty; index += 1) {
          const productCode = labels[index] ?? `${labelPreviewResp.productCode}-${index + 1}`;
          const created = await createServerProduct(apiBaseUrl, {
            ...commonPayloadBase,
            productCode,
          } as ProductDto);
          createdProducts.push(created);
          totalRegisteredQty += 1;
        }

        // 같은 그룹 N대 product 가 모두 만들어진 뒤 PDF 1장을 그룹 단위로 일괄 첨부.
        // 백엔드가 그룹키로 product 들을 다시 찾아 finishedUnitPdf 를 모두 같은 row 로 설정.
        // 완본체뿐 아니라 'PDF 첨부' 체크(일반 시스템)에도 동일 적용 — 완본체 플래그는 백엔드가 안 켠다.
        if ((spec.isFinishedUnit || spec.attachPdf) && spec.finishedUnitPdf && sharedForm.customerId != null) {
          try {
            await uploadFinishedUnitPdf(
              apiBaseUrl,
              {
                customerId: sharedForm.customerId,
                shipDate: sharedForm.shipDate,
                productName: spec.productName.trim(),
                siteId: resolvedSiteId,
              },
              spec.finishedUnitPdf,
            );
          } catch (pdfError) {
            const msg = pdfError instanceof Error ? pdfError.message : '완본체 PDF 업로드 실패';
            onNotify(`시스템은 등록됐지만 PDF 업로드 실패: ${msg}`, 'error');
          }
        }
      }

      const firstLabel = createdProducts[0]?.productCode ?? '';
      const lastLabel = createdProducts[createdProducts.length - 1]?.productCode ?? '';
      const finalLabelRange =
        createdProducts.length > 1 ? `${firstLabel} ~ ${lastLabel}` : firstLabel;

      const contactName = sharedForm.contactName.trim();
      const contactPhone = sharedForm.contactPhone.trim();
      if (resolvedSiteId && contactName && contactPhone) {
        try {
          await createSiteContact(apiBaseUrl, {
            siteId: resolvedSiteId,
            contactName,
            phoneNumber: contactPhone,
            position: sharedForm.contactPosition.trim() || null,
          });
        } catch (contactError) {
          const msg = contactError instanceof Error ? contactError.message : '담당자 등록 실패';
          onNotify(`시스템은 등록됐지만 담당자 저장 실패: ${msg}`, 'error');
        }
      }

      setServerMessage(`${activeSpecs.length}개 사양 / 총 ${totalRegisteredQty}대 등록 완료. 라벨: ${finalLabelRange}`);
      setSharedForm(createDefaultSharedDeliveryForm(currentUser?.id ?? null));
      setSpecDrafts([createEmptyServerSpecDraft()]);
      await onRefresh({ silent: true });
      onNotify(`${activeSpecs.length}개 사양 / 총 ${totalRegisteredQty}대 등록 완료 · ${finalLabelRange}`, 'success');
    } catch (error) {
      const message =
        error instanceof Error
          ? `저장 실패: ${error.message}`
          : '시스템 등록 중 오류가 발생했습니다.';
      setServerMessage(message);
      onNotify(message, 'error');
    } finally {
      setIsSubmittingServer(false);
    }
  };

  return (
    <>
      <section className="legacy-reg-shell">
        <div className="reg-mode-tabs">
          <button
            className={`reg-mode-tab ${registrationMode === 'manual' ? 'is-active' : ''}`}
            onClick={() => setRegistrationMode('manual')}
            type="button">
            직접 등록
          </button>
          <button
            className={`reg-mode-tab ${registrationMode === 'pdf' ? 'is-active' : ''}`}
            onClick={() => setRegistrationMode('pdf')}
            type="button">
            PDF 불러오기
          </button>
        </div>

        {registrationMode === 'pdf' && (
        <section className="legacy-reg-section">

          {pdfStep === 'idle' && (
            <div className="pdf-wizard-upload">
              <label className="pdf-upload-label">
                <input
                  accept=".pdf,application/pdf"
                  type="file"
                  onChange={e => setPdfFile(e.target.files?.[0] ?? null)}
                />
                <span className="pdf-upload-hint">설치의뢰서 PDF 파일을 선택하세요</span>
              </label>
              {pdfFile && <span className="pdf-file-name">{pdfFile.name}</span>}
              <button
                className="primary-button"
                disabled={!pdfFile}
                onClick={handlePdfAnalyze}
                type="button">
                분석 시작
              </button>
            </div>
          )}

          {pdfStep === 'analyzing' && (
            <div className="pdf-wizard-loading">
              <div className="pdf-loading-spinner" />
              <p>PDF를 분석하는 중입니다... (30~60초 소요)</p>
            </div>
          )}

          {pdfStep === 'reviewing' && (
            <div className="pdf-review-panel">
              <div className="pdf-review-header">
                <div>
                  <h4>추출된 정보 검수</h4>
                  <p className="pdf-review-subtitle">OCR 오류가 있으면 직접 수정한 뒤 등록하세요.</p>
                </div>
                <button className="light-button" onClick={() => setPdfStep('idle')} type="button">← 다시 선택</button>
              </div>

              {pdfWarnings.length > 0 && (
                <div className="pdf-review-warnings">
                  {pdfWarnings.map((w, i) => <span key={i}>{w}</span>)}
                </div>
              )}

              <div className="pdf-review-fields">
                <label className="pdf-review-field">
                  <span>제품명</span>
                  <input className="group-edit-input" value={reviewProductName}
                    onChange={e => setReviewProductName(e.target.value)} />
                </label>
                <label className="pdf-review-field">
                  <span>고객사</span>
                  <input className="group-edit-input" value={reviewCustomerName}
                    onChange={e => setReviewCustomerName(e.target.value)} />
                </label>
                <label className="pdf-review-field">
                  <span>생산일</span>
                  <input className="group-edit-input" type="date" max="9999-12-31" value={reviewShipDate}
                    onChange={e => setReviewShipDate(e.target.value)} />
                </label>
                <label className="pdf-review-field">
                  <span>수량</span>
                  <input className="group-edit-input" type="number" min="1" value={reviewQty}
                    onChange={e => setReviewQty(e.target.value)} />
                </label>
              </div>

              <div className="pdf-review-parts-header">
                <strong>부품 목록</strong>
                <span className="pdf-parts-count">{reviewParts.length}개</span>
              </div>
              <div className="pdf-review-parts-list">
                {reviewParts.map(part => (
                  <div className="pdf-review-part-row" key={part.tempId}>
                    <select
                      className="pdf-part-cat-select"
                      value={part.category}
                      onChange={e => setReviewParts(prev =>
                        prev.map(p => p.tempId === part.tempId
                          ? { ...p, category: e.target.value as ComponentCategory, matchedPartId: null }
                          : p))}>
                      {bundle.partCategories.filter(c => !c.deletedAt).map(c => (
                        <option key={c.code} value={c.code}>{c.label}</option>
                      ))}
                    </select>
                    <input
                      className="pdf-part-name-input"
                      value={part.partName}
                      onChange={e => setReviewParts(prev =>
                        prev.map(p => p.tempId === part.tempId
                          ? { ...p, partName: e.target.value }
                          : p))}
                    />
                    <input
                      className="pdf-part-qty-input"
                      min="1"
                      type="number"
                      value={part.quantity}
                      onChange={e => setReviewParts(prev =>
                        prev.map(p => p.tempId === part.tempId
                          ? { ...p, quantity: Math.max(1, Number(e.target.value) || 1) }
                          : p))}
                    />
                    <span className={`pdf-part-match-badge ${part.matchedPartId ? 'is-matched' : ''}`}>
                      {part.matchedPartId ? '매칭' : '미매칭'}
                    </span>
                    <button
                      className="pdf-part-delete-btn"
                      onClick={() => setReviewParts(prev => prev.filter(p => p.tempId !== part.tempId))}
                      type="button">
                      ✕
                    </button>
                  </div>
                ))}
              </div>

              <div className="pdf-review-add-part">
                <select
                  className="group-edit-input"
                  value={reviewAddCat}
                  onChange={e => { setReviewAddCat(e.target.value as ComponentCategory); setReviewAddPartId(''); }}>
                  {bundle.partCategories.filter(c => !c.deletedAt).map(c => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </select>
                <select
                  className="group-edit-input"
                  value={reviewAddPartId}
                  onChange={e => setReviewAddPartId(Number(e.target.value) || '')}>
                  <option value="">부품 선택</option>
                  {reviewCatParts.map(p => (
                    <option key={p.id} value={p.id}>{p.partName}</option>
                  ))}
                </select>
                <input
                  className="pdf-part-qty-input"
                  min="1"
                  type="number"
                  value={reviewAddQty}
                  onChange={e => setReviewAddQty(Math.max(1, Number(e.target.value) || 1))}
                />
                <button
                  className="light-button"
                  disabled={!reviewAddPartId}
                  onClick={() => {
                    const part = reviewCatParts.find(p => p.id === reviewAddPartId);
                    if (!part) return;
                    setReviewParts(prev => [...prev, {
                      tempId: `add-${Date.now()}`,
                      category: reviewAddCat,
                      partName: part.partName,
                      quantity: reviewAddQty,
                      matchedPartId: part.id,
                    }]);
                    setReviewAddPartId('');
                    setReviewAddQty(1);
                  }}
                  type="button">
                  + 추가
                </button>
              </div>

              <button
                className="primary-button pdf-register-btn"
                onClick={handlePdfRegister}
                type="button">
                검수 완료 · 시스템 등록
              </button>
            </div>
          )}

          {pdfStep === 'registering' && (
            <div className="pdf-wizard-loading">
              <div className="pdf-loading-spinner" />
              <p>시스템을 등록하는 중입니다...</p>
            </div>
          )}

          {pdfStep === 'done' && (
            <div className="pdf-wizard-done">
              <div className="pdf-done-icon">✓</div>
              <p>{pdfDoneMessage}</p>
              <button
                className="light-button"
                onClick={() => setPdfStep('idle')}
                type="button">
                다른 PDF 등록하기
              </button>
            </div>
          )}
        </section>
        )}

        {registrationMode === 'manual' && (
        <div className="system-registration-workspace">
        <div className="system-registration-main">
        <section className="legacy-reg-section system-common-section">
          <div className="legacy-reg-legend">납품 공통 정보</div>
          <p className="server-common-caption">
            고객사, 납품처, 생산일/납품일, 담당자는 위에서 한 번만 입력하고 아래에서 사양 폼을 필요한 만큼 추가합니다.
          </p>
          <div className="reg-info-compact-grid">
            {/* 고객사는 한 줄 전체로 빼서, 아래 생산일·납품일·납품유형이 한 행에 나란히 정렬되게 한다. */}
            <div className="reg-info-field reg-info-col3">
              <span>
                고객사(매출처) <em>*</em>
                {hasMatchedCustomer && <mark className="reg-info-badge matched">매칭</mark>}
                {!hasMatchedCustomer && sharedForm.customerName && <mark className="reg-info-badge pending">미매칭</mark>}
              </span>
              <div className="reg-dual-customer-row">
                <div className="reg-autocomplete-wrap">
                  <input
                    id="reg-customer-name"
                    onChange={event => {
                      const nextName = event.target.value;
                      if (!nextName.trim()) {
                        setSharedForm(current => ({
                          ...current,
                          customerId: null,
                          customerName: '',
                          siteId: null,
                          siteName: '',
                        }));
                        return;
                      }
                      const matchedCustomerOption = findCustomerByName(customerOptions, nextName);
                      const nextCustomerId = matchedCustomerOption?.id ?? null;
                      setSharedForm(current => ({
                        ...current,
                        customerId: nextCustomerId,
                        customerName: nextName,
                        siteId: current.customerId === nextCustomerId ? current.siteId : null,
                        siteName: current.customerId === nextCustomerId ? current.siteName : '',
                      }));
                    }}
                    placeholder="매출처 한 글자 이상 입력"
                    value={sharedForm.customerName}
                  />
                  {sharedForm.customerName.trim() && !hasMatchedCustomer && customerSuggestions.length > 0 && (
                    <div className="reg-autocomplete-list">
                      {customerSuggestions.map(customer => (
                        <button
                          key={customer.id}
                          type="button"
                          onClick={() => setSharedForm(current => ({
                            ...current,
                            customerId: customer.id,
                            customerName: customer.customerName,
                            siteId: current.customerId === customer.id ? current.siteId : null,
                            siteName: current.customerId === customer.id ? current.siteName : '',
                          }))}
                        >
                          {customer.customerName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {!hasMatchedCustomer && sharedForm.customerName.trim() && (
                  <button
                    type="button"
                    className="primary-button"
                    disabled={isCreatingCustomer}
                    onClick={() => {
                      setCustomerModalDraft({
                        customerName: sharedForm.customerName.trim(),
                        customerCode: '',
                      });
                      setIsCustomerModalOpen(true);
                    }}
                  >
                    + 고객사 등록…
                  </button>
                )}
              </div>
            </div>
            <label className="reg-info-field">
              <span>생산일</span>
              <input
                id="reg-ship-date"
                onChange={event => {
                  const value = event.target.value;
                  // 생산일을 입력/변경하면 납품일도 항상 같은 날짜로 맞춘다.
                  // (필요하면 아래 납품일 칸에서 따로 변경 가능 — 단, 생산일을 다시 바꾸면 또 따라온다.)
                  setSharedForm(current => ({
                    ...current,
                    shipDate: value,
                    deliveryScheduledDate: value,
                  }));
                }}
                type="date" max="9999-12-31"
                value={sharedForm.shipDate}
              />
            </label>
            <label className="reg-info-field">
              <span>납품일</span>
              <input
                onChange={event =>
                  setSharedForm(current => ({ ...current, deliveryScheduledDate: event.target.value }))
                }
                type="date" max="9999-12-31"
                value={sharedForm.deliveryScheduledDate}
              />
              <small className="reg-field-hint">비우면 생산일과 같게 자동 설정됩니다</small>
            </label>
            <label className="reg-info-field">
              <span>
                납품 유형
                {sharedForm.deliveryType === 'BMT' && (
                  <mark className="reg-info-badge matched">회수 대상</mark>
                )}
              </span>
              <select
                value={sharedForm.deliveryType}
                onChange={event =>
                  setSharedForm(current => ({
                    ...current,
                    deliveryType: event.target.value as SharedDeliveryForm['deliveryType'],
                  }))
                }
              >
                <option value="SALE">판매</option>
                <option value="BMT">BMT</option>
              </select>
            </label>
            <label className="reg-info-field">
              <span>라벨 시작 번호</span>
              <input
                min="1"
                onChange={event =>
                  setSharedForm(current => ({ ...current, labelStartSequence: event.target.value }))
                }
                placeholder={labelPreview ? `자동 ${labelPreview.startSequence}` : '자동'}
                type="number"
                value={sharedForm.labelStartSequence}
              />
            </label>
            <label className="reg-info-field">
              <span>유지보수 기간</span>
              <select
                value={sharedForm.maintenancePeriodMonths}
                onChange={event =>
                  setSharedForm(current => ({ ...current, maintenancePeriodMonths: event.target.value }))
                }
              >
                <option value="">미지정</option>
                <option value="12">1년</option>
                <option value="24">2년</option>
                <option value="36">3년</option>
                <option value="48">4년</option>
                <option value="60">5년</option>
                <option value="72">6년</option>
              </select>
            </label>
            <label className="reg-info-field reg-info-col3">
              <span>
                납품지역
                {sharedForm.siteId && <mark className="reg-info-badge matched">선택됨</mark>}
              </span>
              <SiteCombobox
                apiBaseUrl={apiBaseUrl}
                customerId={sharedForm.customerId}
                value={sharedForm.siteId}
                valueName={sharedForm.siteName}
                onChange={(siteId, siteName) =>
                  setSharedForm(current => ({
                    ...current,
                    siteId,
                    siteName,
                  }))
                }
              />
            </label>
            <label className="reg-info-field reg-info-col3">
              <span>담당자 정보 <small>(선택)</small></span>
              <div className="reg-inline-fields">
                <input
                  onChange={event =>
                    setSharedForm(current => ({ ...current, contactName: event.target.value }))
                  }
                  placeholder="이름 예: 홍길동"
                  value={sharedForm.contactName}
                />
                <input
                  onChange={event =>
                    setSharedForm(current => ({ ...current, contactPosition: event.target.value }))
                  }
                  placeholder="직급 예: 과장"
                  value={sharedForm.contactPosition}
                />
                <input
                  onChange={event =>
                    setSharedForm(current => ({ ...current, contactPhone: formatPhoneNumberInput(event.target.value) }))
                  }
                  inputMode="numeric"
                  maxLength={13}
                  placeholder="전화번호 예: 010-1234-5678"
                  value={sharedForm.contactPhone}
                />
              </div>
            </label>
            <label className="reg-info-field">
              <span>영업담당</span>
              <select
                onChange={event =>
                  setSharedForm(current => ({
                    ...current,
                    salesOwnerUserId: event.target.value ? Number(event.target.value) : null,
                  }))
                }
                value={sharedForm.salesOwnerUserId ?? ''}>
                <option value="">선택</option>
                {salesOwnerOptions.map(user => (
                  <option key={user.id} value={user.id ?? ''}>{user.userName}</option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <div className="server-spec-stack">
          {specDrafts.map((spec, index) => (
            <ServerSpecEditor
              key={spec.id}
              apiBaseUrl={apiBaseUrl}
              shipDate={sharedForm.shipDate}
              spec={spec}
              specIndex={index}
              hasMatchedCustomer={hasMatchedCustomer}
              allPartCandidates={allPartCandidates}
              partCategories={bundle.partCategories}
              canRemove={specDrafts.length > 1}
              labelPreview={specLabelPreviews[index] ?? null}
              labelPreviewError={labelPreviewError}
              isLoadingLabelPreview={isLoadingLabelPreview}
              onPatchSpec={handlePatchSpec}
              onRemoveSpec={handleRemoveSpec}
              onRefresh={onRefresh}
              onNotify={onNotify}
            />
          ))}
        </div>
        </div>

        <aside className="system-registration-summary">
          <div className="system-summary-head">
            <span>등록 요약</span>
            <strong>{activeSpecCount || specDrafts.length}개 사양</strong>
          </div>
          <dl className="system-summary-list">
            <div>
              <dt>매출처</dt>
              <dd>{sharedForm.customerName || '미입력'}</dd>
            </div>
            <div>
              <dt>납품지역</dt>
              <dd>{sharedForm.siteName || '미선택'}</dd>
            </div>
            <div>
              <dt>생산일</dt>
              <dd>{sharedForm.shipDate || '미입력'}</dd>
            </div>
            <div>
              <dt>납품일</dt>
              <dd>{sharedForm.deliveryScheduledDate || '생산일과 동일'}</dd>
            </div>
            <div>
              <dt>수량</dt>
              <dd>{totalPreviewQuantity}대</dd>
            </div>
            <div>
              <dt>부품</dt>
              <dd>{selectedPartCount}개 선택</dd>
            </div>
            <div className="is-wide">
              <dt>라벨</dt>
              <dd>{labelSummary}</dd>
            </div>
          </dl>

          <div className="reg-checklist">
            <strong className="reg-checklist-title">
              {pendingCheckCount > 0 ? `입력 ${pendingCheckCount}개 남음` : '모두 입력했습니다'}
            </strong>
            <ul className="reg-checklist-list">
              {summaryChecks.map(item => {
                if (item.ready) {
                  return (
                    <li className="reg-checklist-item is-ready" key={item.label}>
                      <span aria-hidden="true" className="reg-checklist-mark">✓</span>
                      <span className="reg-checklist-label">{item.label}</span>
                      <span className="reg-checklist-sr">완료</span>
                    </li>
                  );
                }
                const body = (
                  <>
                    <span aria-hidden="true" className="reg-checklist-mark">○</span>
                    <span className="reg-checklist-label">{item.label}</span>
                    <span className="reg-checklist-sr">필요</span>
                    <span className={`reg-checklist-hint${item.isError ? ' is-error' : ''}`}>{item.hint}</span>
                  </>
                );
                const targetId = item.targetId;
                return (
                  <li className={`reg-checklist-item is-pending${targetId ? ' has-go' : ''}`} key={item.label}>
                    {targetId ? (
                      <button className="reg-checklist-go" onClick={() => focusField(targetId)} type="button">
                        {body}
                      </button>
                    ) : body}
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="system-summary-actions">
            <button
              className="light-button"
              disabled={isSubmittingServer}
              onClick={handleAddSpecForm}
              type="button">
              + 사양 추가
            </button>
            <button
              className="primary-button"
              disabled={isSubmittingServer || bundle.source !== 'live'}
              onClick={() => void handleServerSubmit()}
              type="button">
              {isSubmittingServer ? '등록 중...' : bundle.source !== 'live' ? '백엔드 연결 필요' : '전체 등록'}
            </button>
          </div>
          {serverMessage ? <div className="inline-message">{serverMessage}</div> : null}
        </aside>
        </div>
        )}

        {/* '납품 단계 관리'는 납품 관리(납품이력) 화면으로 통합 이전됨 — 여기서는 제거. */}
      </section>

      {isCustomerModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <header className="modal-header">
              <h3>고객사 등록</h3>
              <button type="button" className="ghost-button" onClick={() => setIsCustomerModalOpen(false)}>✕</button>
            </header>
            <div className="modal-body" style={{ display: 'grid', gap: '10px' }}>
              <label className="reg-info-field">
                <span>고객사명 <em>*</em></span>
                <input
                  autoFocus
                  placeholder="예: 파람테크"
                  value={customerModalDraft.customerName}
                  onChange={e => setCustomerModalDraft(d => ({ ...d, customerName: e.target.value }))}
                />
              </label>
              <label className="reg-info-field">
                <span>고객사 코드 <small>(수동 입력, 규칙 미정 시 비워도 됨)</small></span>
                <input
                  placeholder="예: PUDC-0001"
                  value={customerModalDraft.customerCode}
                  onChange={e => setCustomerModalDraft(d => ({ ...d, customerCode: e.target.value }))}
                />
              </label>
            </div>
            <footer className="modal-footer" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" className="ghost-button" onClick={() => setIsCustomerModalOpen(false)} disabled={isCreatingCustomer}>
                취소
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={isCreatingCustomer || !customerModalDraft.customerName.trim()}
                onClick={async () => {
                  const name = customerModalDraft.customerName.trim();
                  if (!name) return;
                  setIsCreatingCustomer(true);
                  try {
                    const saved = await createCustomer(apiBaseUrl, {
                      customerName: name,
                      customerCode: customerModalDraft.customerCode.trim() || null,
                    });
                    await onRefresh({ silent: true });
                    setSharedForm(current => ({
                      ...current,
                      customerId: saved.id ?? null,
                      customerName: saved.customerName,
                      siteId: null,
                      siteName: '',
                    }));
                    onNotify(`고객사 "${saved.customerName}" 등록 완료`, 'success');
                    setIsCustomerModalOpen(false);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : '고객사 등록 실패';
                    onNotify(msg, 'error');
                  } finally {
                    setIsCreatingCustomer(false);
                  }
                }}>
                {isCreatingCustomer ? '등록 중…' : '등록'}
              </button>
            </footer>
          </div>
        </div>
      )}

    </>
  );
}
